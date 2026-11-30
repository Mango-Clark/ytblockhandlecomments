import { getHandleCompareKey, type PairRecord } from './02-utils-i18n.ts';
import { createPairFingerprint, createRuleFingerprint, decideJournalRecovery, groupJournalPairEntries, type JournalOperation, type JournalPairEntry, type JournalRevision } from './04b-storage-v3-journal.ts';
import type { V3Snapshot } from './04c-storage-v3-schema.ts';

export type PairJournalSnapshot = {
	clear: JournalRevision | null;
	entries: JournalPairEntry[];
};

function pairState(group: JournalPairEntry[], clear: JournalRevision | null) {
	const entries = [...group].sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0);
	const active = entries.find(entry => !entry.deleted && entry.item && (!clear || entry.revision.clock > clear.clock
		|| (entry.revision.clock === clear.clock && entry.revision.writer.localeCompare(clear.writer) > 0)));
	const revision = JSON.stringify(entries.map(entry => [entry.key, entry.revision, entry.deleted]));
	return { revision, value: active?.item || null };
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
	const handles = new Set<string>();
	for (const entry of newPairs.entries) {
		const prior = oldKeys.get(entry.key);
		if (JSON.stringify(prior) === JSON.stringify(entry)) continue;
		if (prior?.item) handles.add(prior.item.handle);
		if (entry.item) handles.add(entry.item.handle);
	}
	const oldGroups = groupJournalPairEntries(oldPairs.entries, true);
	const newGroups = groupJournalPairEntries(newPairs.entries, true);
	return {
		version: 1, id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, kind, phase: 'prepared', caseSensitive, exactPairHandles: true,
		previousBlockClear: previous.sync.clear, blockClear: target.sync.clear,
		pairClear: oldPairs.clear, targetPairClear: kind === 'clear' ? newPairs.clear : null,
		pairFingerprint, targetPairFingerprint, previousRuleFingerprint, targetRuleFingerprint,
		previousRules: previous.items, targetRules: target.items,
		rules: kind === 'clear' ? [] : after.filter(entry => JSON.stringify(previousByKey.get(entry.key)) !== JSON.stringify(entry)),
		pairs: Array.from(handles, (handle: string) => {
			const prior = pairState(oldGroups.get(handle) || [], oldPairs.clear);
			return { handle, previousRevision: prior.revision, previous: prior.value, target: pairState(newGroups.get(handle) || [], newPairs.clear).value };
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
	const exact = operation.exactPairHandles || caseSensitive;
	const groups = groupJournalPairEntries(current.entries, exact);
	return decideJournalRecovery(operation, {
		caseSensitive, blockClear: snapshot.sync.clear, pairClear: current.clear,
		pairFingerprint: pairs, ruleFingerprint: fingerprint,
		ruleEntries: new Map(rules.map(entry => [entry.key, entry])),
		pairs: new Map(operation.pairs.map(change => [change.handle, pairState(groups.get(getHandleCompareKey(change.handle, exact)) || [], current.clear)]))
	});
}

export function pairJournalTarget(operation: JournalOperation): PairJournalSnapshot {
	const entries = JSON.parse(operation.targetPairFingerprint) as Array<[string, JournalRevision, boolean, PairRecord | null]>;
	return {
		clear: operation.kind === 'clear' ? operation.targetPairClear : operation.pairClear,
		entries: entries.map(([key, revision, deleted, item]) => ({ key, revision, deleted, item }))
	};
}
