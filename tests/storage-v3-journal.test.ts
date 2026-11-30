import test from 'node:test';
import assert from 'node:assert/strict';
import type { PairRecord } from '../src/02-utils-i18n.ts';
import { createPairFingerprint, createRuleFingerprint, decideJournalRecovery, isValidJournalOperation, type JournalRecoveryState } from '../src/04b-storage-v3-journal.ts';
import { migrateV2Snapshot } from '../src/04c-storage-v3-schema.ts';
import { preparePairOperation, recoverPairOperation } from '../src/04f-storage-v3-pairs.ts';

const pair: PairRecord = { handle: '@alpha', ucid: 'UC12345678901234567890', verifiedAt: 10, status: 'verified', source: 'page', lastResolvedUcid: 'UC12345678901234567890', lastError: null };
const revision = { clock: 1, writer: 'w' };
const beforeFingerprint = createPairFingerprint([{ key: 'h:@alpha', revision, deleted: false, item: pair }])!;
const afterFingerprint = createPairFingerprint([{ key: 'h:@alpha', revision: { clock: 2, writer: 'w' }, deleted: true, item: pair }])!;
const removedRule = { key: 'h:@alpha', revision, deleted: true, item: { type: 'handle' as const, value: '@alpha' } };
const removedRuleFingerprint = createRuleFingerprint([removedRule])!;
const previousRuleFingerprint = createRuleFingerprint([{ ...removedRule, revision: { clock: 0, writer: 'w' }, deleted: false }])!;
const pairRevision = JSON.stringify([['h:@alpha', revision, false]]);
const operation = {
	version: 1 as const, id: 'operation-1', kind: 'remove' as const, phase: 'prepared' as const,
	caseSensitive: false, previousBlockClear: null, blockClear: null, pairClear: null, targetPairClear: null,
	pairFingerprint: beforeFingerprint, targetPairFingerprint: afterFingerprint, previousRuleFingerprint, targetRuleFingerprint: removedRuleFingerprint,
	previousRules: [{ type: 'handle' as const, value: '@alpha' }], targetRules: [],
	rules: [removedRule],
	pairs: [{ handle: '@alpha', previousRevision: pairRevision, previous: pair, target: null }]
};
const state = (): JournalRecoveryState => ({
	caseSensitive: false, blockClear: null, pairClear: null, pairFingerprint: beforeFingerprint, ruleFingerprint: removedRuleFingerprint,
	ruleEntries: new Map([['h:@alpha', { revision: { clock: 1, writer: 'w' }, deleted: true, item: { type: 'handle', value: '@alpha' } }]]),
	pairs: new Map([['@alpha', { revision: pairRevision, value: pair }]])
});

test('journal recovery applies only pairs still at their recorded revision', () => {
	const decision = decideJournalRecovery(operation, state());
	assert.equal(decision.status, 'apply');
	if (decision.status === 'apply') assert.deepEqual(decision.changes.map(change => change.handle), ['@alpha']);
});

test('bulk pair journal preparation visits each handle a bounded number of times', () => {
	let handleReads = 0;
	const entries = Array.from({ length: 256 }, (_: unknown, index: number) => {
		const handle = `@pair${index}`;
		return { key: `h:${handle}`, revision, deleted: false, item: { ...pair, get handle() { handleReads++; return handle; } } };
	});
	const rules = migrateV2Snapshot({ version: 2, items: [] })!;
	const previous = { clear: null, entries: [] };
	const plan = preparePairOperation(rules, rules, previous, { clear: null, entries }, 'import', false);
	assert.equal(plan.pairs.length, entries.length);
	assert.ok(handleReads <= entries.length * 16, `read ${handleReads} handles for ${entries.length} entries`);
	assert.equal(isValidJournalOperation(plan), true);
	const pending = { ...rules, bridge: { ...rules.bridge, operation: plan } };
	assert.equal(recoverPairOperation(pending, previous).status, 'apply');
	handleReads = 0;
	assert.equal(recoverPairOperation(pending, { clear: null, entries }).status, 'complete');
	assert.ok(handleReads <= entries.length * 16, `read ${handleReads} handles recovering ${entries.length} entries`);
});

test('already applied journal target is an idempotent completion', () => {
	const current = state();
	current.pairs.set('@alpha', { revision: '[]', value: null });
	current.pairFingerprint = operation.targetPairFingerprint;
	assert.equal(decideJournalRecovery(operation, current).status, 'complete');
});

test('journal recovery rejects newer rules, changed rule state, pairs, clears and case policy', () => {
	for (const change of ['revision', 'ruleState', 'pair', 'blockClear', 'pairClear', 'case']) {
		const current = state();
		if (change === 'revision') current.ruleEntries.get('h:@alpha')!.revision = { clock: 2, writer: 'w' };
		if (change === 'ruleState') current.ruleEntries.get('h:@alpha')!.deleted = false;
		if (change === 'pair') current.pairs.set('@alpha', { revision: '[]', value: { ...pair, ucid: 'UC09876543210987654321' } });
		if (change === 'blockClear') current.blockClear = { clock: 2, writer: 'w' };
		if (change === 'pairClear') current.pairClear = { clock: 2, writer: 'w' };
		if (change === 'case') current.caseSensitive = true;
		assert.equal(decideJournalRecovery(operation, current).status, 'conflict');
	}
});

test('journal validation rejects malformed, omitted, duplicated or extra changes', () => {
	assert.equal(isValidJournalOperation(operation), true);
	for (const invalid of [null, {}, { ...operation, version: 2 }, { ...operation, phase: 'unknown' },
		{ ...operation, pairs: [operation.pairs[0], operation.pairs[0]] },
		{ ...operation, previousRules: [{ type: 'handle', value: 'bad' }] },
		{ ...operation, pairs: [{ ...operation.pairs[0], target: { ...pair, ucid: 'bad' } }] },
		{ ...operation, rules: [] },
		{ ...operation, rules: [...operation.rules, { ...operation.rules[0], key: 'h:@extra' }] },
		{ ...operation, rules: [{ ...operation.rules[0], revision: { clock: 'bad', writer: 'w' } }] }]) {
		assert.equal(isValidJournalOperation(invalid), false);
	}
});

test('clear recovery recognizes its own target clear but rejects another clear', () => {
	const target = { clock: 2, writer: 'ours' };
	const activeRuleFingerprint = createRuleFingerprint([{ ...removedRule, deleted: false }])!;
	const clearOperation = { ...operation, kind: 'clear' as const, blockClear: { clock: 2, writer: 'ours' }, targetPairClear: target, targetPairFingerprint: beforeFingerprint, previousRuleFingerprint: activeRuleFingerprint, targetRuleFingerprint: activeRuleFingerprint, rules: [] };
	const current = state();
	current.blockClear = clearOperation.blockClear;
	current.ruleEntries.get('h:@alpha')!.deleted = false;
	current.ruleFingerprint = activeRuleFingerprint;
	assert.equal(decideJournalRecovery(clearOperation, current).status, 'apply');
	current.pairClear = target;
	current.pairs.set('@alpha', { revision: '[]', value: null });
	assert.equal(decideJournalRecovery(clearOperation, current).status, 'complete');
	current.pairClear = { clock: 3, writer: 'other' };
	assert.equal(decideJournalRecovery(clearOperation, current).status, 'conflict');
});

test('journal treats verified-to-stale status changes as the same pair', () => {
	const current = state();
	current.pairs.set('@alpha', { revision: pairRevision, value: { ...pair, status: 'stale' } });
	assert.equal(decideJournalRecovery(operation, current).status, 'apply');
});


test('clear journal rejects an equal or older pair clear revision', () => {
	const previous = { clock: 7, writer: 'b' };
	const activeFingerprint = createRuleFingerprint([{ ...removedRule, deleted: false }])!;
	for (const target of [previous, { clock: 6, writer: 'z' }, { clock: 7, writer: 'a' }]) {
		assert.equal(isValidJournalOperation({ ...operation, kind: 'clear', rules: [], pairs: [{ ...operation.pairs[0], previous: null }], targetPairFingerprint: beforeFingerprint, previousRuleFingerprint: activeFingerprint, targetRuleFingerprint: activeFingerprint, blockClear: { clock: 1, writer: 'w' }, pairClear: previous, targetPairClear: target }), false);
	}
	assert.equal(isValidJournalOperation({ ...operation, kind: 'clear', rules: [], pairs: [{ ...operation.pairs[0], previous: null }], targetPairFingerprint: beforeFingerprint, previousRuleFingerprint: activeFingerprint, targetRuleFingerprint: activeFingerprint, blockClear: { clock: 1, writer: 'w' }, pairClear: previous, targetPairClear: { clock: 7, writer: 'c' } }), true);
});


test('a new shared-UCID reference causes conflict before pair removal or clear', () => {
	const current = state();
	current.pairFingerprint = createPairFingerprint([{ key: 'h:@alpha', revision, deleted: false, item: pair }, { key: 'h:@peer', revision, deleted: false, item: { ...pair, handle: '@peer' } }])!;
	assert.equal(decideJournalRecovery(operation, current).status, 'conflict');
	const activeFingerprint = createRuleFingerprint([{ ...removedRule, deleted: false }])!;
	const clearOperation = { ...operation, kind: 'clear' as const, blockClear: { clock: 2, writer: 'ours' }, targetPairClear: { clock: 2, writer: 'ours' }, targetPairFingerprint: beforeFingerprint, previousRuleFingerprint: activeFingerprint, targetRuleFingerprint: activeFingerprint, rules: [] };
	current.blockClear = clearOperation.blockClear;
	assert.equal(decideJournalRecovery(clearOperation, current).status, 'conflict');
});


test('pair fingerprint is stable across ordering and verified-to-stale normalization', () => {
	const first = [{ key: 'h:@alpha', revision, deleted: false, item: pair }, { key: 'h:@peer', revision, deleted: false, item: { ...pair, handle: '@peer' } }];
	const second = [{ ...first[1], item: { ...first[1].item, status: 'stale' as const } }, first[0]];
	assert.equal(createPairFingerprint(first), createPairFingerprint(second));
	assert.equal(createPairFingerprint([first[0], first[0]]), null);
});

test('an acknowledged pair phase never reapplies an older pair state', () => {
	const applied = { ...operation, phase: 'pairs-applied' as const };
	assert.equal(decideJournalRecovery(applied, state()).status, 'conflict');
	const current = state();
	current.pairs.set('@alpha', { revision: '[]', value: null });
	current.pairFingerprint = afterFingerprint;
	assert.equal(decideJournalRecovery(applied, current).status, 'complete');
});


test('journal recovery rejects unrelated rules added after a clear', () => {
	const current = state();
	const active = { ...removedRule, deleted: false };
	const clearOperation = { ...operation, kind: 'clear' as const, blockClear: { clock: 2, writer: 'ours' }, targetPairClear: { clock: 2, writer: 'ours' }, targetPairFingerprint: beforeFingerprint, previousRuleFingerprint: createRuleFingerprint([active])!, targetRuleFingerprint: createRuleFingerprint([active])!, rules: [] };
	current.blockClear = clearOperation.blockClear;
	current.ruleEntries.get('h:@alpha')!.deleted = false;
	current.ruleFingerprint = createRuleFingerprint([active, { key: 'i:UC12345678901234567890', revision: { clock: 3, writer: 'peer' }, deleted: false, item: { type: 'id', value: 'UC12345678901234567890' } }])!;
	assert.equal(decideJournalRecovery(clearOperation, current).status, 'conflict');
});


test('pair fingerprints must match the recorded before and target changes', () => {
	assert.equal(isValidJournalOperation({ ...operation, targetPairFingerprint: beforeFingerprint }), false);
	assert.equal(isValidJournalOperation({ ...operation, pairs: [{ ...operation.pairs[0], previousRevision: '[]' }] }), false);
	const peer = { ...pair, handle: '@peer' };
	const altered = createPairFingerprint([{ key: 'h:@alpha', revision: { clock: 2, writer: 'w' }, deleted: true, item: pair }, { key: 'h:@peer', revision, deleted: false, item: peer }])!;
	assert.equal(isValidJournalOperation({ ...operation, targetPairFingerprint: altered }), false);
});

test('clear target must suppress every active pair revision', () => {
	const latePair = createPairFingerprint([{ key: 'h:@alpha', revision: { clock: 10, writer: 'peer' }, deleted: false, item: pair }])!;
	const activeRules = createRuleFingerprint([{ ...removedRule, deleted: false }])!;
	const invalid = { ...operation, kind: 'clear', rules: [], pairs: [], blockClear: { clock: 2, writer: 'ours' }, targetPairClear: { clock: 2, writer: 'ours' }, pairFingerprint: latePair, targetPairFingerprint: latePair, previousRuleFingerprint: activeRules, targetRuleFingerprint: activeRules };
	assert.equal(isValidJournalOperation(invalid), false);
});

test('ambiguous case variants cannot be guessed during journal recovery', () => {
	const before = createPairFingerprint([{ key: 'h:@alpha', revision, deleted: false, item: pair }, { key: 'h:@Alpha', revision, deleted: false, item: { ...pair, handle: '@Alpha' } }])!;
	const target = createPairFingerprint([{ key: 'h:@alpha', revision: { clock: 2, writer: 'w' }, deleted: true, item: pair }, { key: 'h:@Alpha', revision, deleted: false, item: { ...pair, handle: '@Alpha' } }])!;
	assert.equal(isValidJournalOperation({ ...operation, pairFingerprint: before, targetPairFingerprint: target, pairs: [{ ...operation.pairs[0], previousRevision: JSON.stringify([['h:@Alpha', revision, false], ['h:@alpha', revision, false]]) }] }), false);
});
