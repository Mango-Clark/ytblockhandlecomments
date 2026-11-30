import { getHandleCompareKey, type PairRecord } from './02-utils-i18n.ts';
import { createPairFingerprint, createRuleFingerprint, decideJournalRecovery, type JournalOperation, type JournalPairEntry, type JournalRevision } from './04b-storage-v3-journal.ts';
import type { V3Snapshot } from './04c-storage-v3-schema.ts';

export type PairJournalSnapshot = {
	clear: JournalRevision | null;
	entries: JournalPairEntry[];
};

const canonicalPairKey = (handle: string, exact: boolean) => getHandleCompareKey(handle, exact);
function pairsFor(snapshot: PairJournalSnapshot, handle: string, exact: boolean) {
	const key = canonicalPairKey(handle, exact);
	const entries = snapshot.entries.filter(entry => (entry.item ? canonicalPairKey(entry.item.handle, exact) : entry.key) === key);
	entries.sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0);
	const active = entries.filter(entry => !entry.deleted && entry.item && (!snapshot.clear || entry.revision.clock > snapshot.clear.clock
		|| (entry.revision.clock === snapshot.clear.clock && entry.revision.writer.localeCompare(snapshot.clear.writer) > 0)));
	const revision = JSON.stringify(entries.map(entry => [entry.key, entry.revision, entry.deleted]));
	return { revision, value: active[0]?.item || null };
}

const ruleEntries = (snapshot: V3Snapshot) => Object.entries(snapshot.sync.entries).map(([key, entry]) => ({ ...entry, key, item: entry.item || null }));

export function preparePairOperation(
	previous: V3Snapshot, target: V3Snapshot, oldPairs: PairJournalSnapshot, newPairs: PairJournalSnapshot,
	kind: JournalOperation['kind'], caseSensitive: boolean
): JournalOperation {
	const before = ruleEntries(previous);
	const after = ruleEntries(target);
	const previousByKey = new Map(before.map(entry => [entry.key, entry]));
	const pairFingerprint = createPairFingerprint(oldPairs.entries);
	const targetPairFingerprint = createPairFingerprint(newPairs.entries);
	const previousRuleFingerprint = createRuleFingerprint(before);
	const targetRuleFingerprint = createRuleFingerprint(after);
	if (pairFingerprint === null || targetPairFingerprint === null || previousRuleFingerprint === null || targetRuleFingerprint === null) throw new Error('Invalid pairing state');
	const oldKeys = new Map(oldPairs.entries.map(entry => [entry.key, entry]));
	const handles = new Map<string | null, string>();
	for (const entry of newPairs.entries) {
		const prior = oldKeys.get(entry.key);
		if (JSON.stringify(prior) === JSON.stringify(entry)) continue;
		if (prior?.item) handles.set(canonicalPairKey(prior.item.handle, true), prior.item.handle);
		if (entry.item) handles.set(canonicalPairKey(entry.item.handle, true), entry.item.handle);
	}
	return {
		version: 1, id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, kind, phase: 'prepared', caseSensitive, exactPairHandles: true,
		previousBlockClear: previous.sync.clear, blockClear: target.sync.clear,
		pairClear: oldPairs.clear, targetPairClear: kind === 'clear' ? newPairs.clear : null,
		pairFingerprint, targetPairFingerprint, previousRuleFingerprint, targetRuleFingerprint,
		previousRules: previous.items, targetRules: target.items,
		rules: kind === 'clear' ? [] : after.filter(entry => JSON.stringify(previousByKey.get(entry.key)) !== JSON.stringify(entry)),
		pairs: Array.from(handles.values(), (handle: string) => {
			const prior = pairsFor(oldPairs, handle, true);
			return { handle, previousRevision: prior.revision, previous: prior.value, target: pairsFor(newPairs, handle, true).value };
		})
	};
}

export function recoverPairOperation(snapshot: V3Snapshot, current: PairJournalSnapshot) {
	const operation = snapshot.bridge.operation;
	const pairs = createPairFingerprint(current.entries);
	const rules = ruleEntries(snapshot);
	const fingerprint = createRuleFingerprint(rules);
	if (!operation || pairs === null || fingerprint === null) return { status: 'conflict' as const };
	const { caseSensitive } = operation;
	return decideJournalRecovery(operation, {
		caseSensitive, blockClear: snapshot.sync.clear, pairClear: current.clear,
		pairFingerprint: pairs, ruleFingerprint: fingerprint,
		ruleEntries: new Map(rules.map(entry => [entry.key, entry])),
		pairs: new Map(operation.pairs.map(change => [change.handle, pairsFor(current, change.handle, operation.exactPairHandles || caseSensitive)]))
	});
}

export function pairJournalTarget(operation: JournalOperation): PairJournalSnapshot {
	const entries = JSON.parse(operation.targetPairFingerprint) as Array<[string, JournalRevision, boolean, PairRecord | null]>;
	return {
		clear: operation.kind === 'clear' ? operation.targetPairClear : operation.pairClear,
		entries: entries.map(([key, revision, deleted, item]) => ({ key, revision, deleted, item }))
	};
}
