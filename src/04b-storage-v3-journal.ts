import { getHandleCompareKey, getItemKey, isChannelId, type BlockItem, type PairRecord } from './02-utils-i18n.ts';
import { isValidStoredKey, isValidStoredRule } from './04a-storage-validation.ts';

export type JournalRevision = { clock: number; writer: string };
export type JournalRuleEntry = { revision: JournalRevision; deleted: boolean; item: BlockItem | null };
export type JournalRuleChange = JournalRuleEntry & { key: string };
export type JournalPairChange = { handle: string; previousRevision: string; previous: PairRecord | null; target: PairRecord | null };
export type JournalOperation = {
	version: 1;
	id: string;
	kind: 'remove' | 'clear' | 'rename' | 'import';
	phase: 'prepared' | 'pairs-applied';
	caseSensitive: boolean;
	exactPairHandles?: true;
	previousBlockClear: JournalRevision | null;
	blockClear: JournalRevision | null;
	pairClear: JournalRevision | null;
	targetPairClear: JournalRevision | null;
	pairFingerprint: string;
	targetPairFingerprint: string;
	previousRuleFingerprint: string;
	targetRuleFingerprint: string;
	previousRules: BlockItem[];
	targetRules: BlockItem[];
	rules: JournalRuleChange[];
	pairs: JournalPairChange[];
};
export type JournalRecoveryState = {
	caseSensitive: boolean;
	blockClear: JournalRevision | null;
	pairClear: JournalRevision | null;
	pairFingerprint: string;
	ruleFingerprint: string;
	ruleEntries: Map<string, JournalRuleEntry>;
	pairs: Map<string, { revision: string; value: PairRecord | null }>;
};
export type JournalRecoveryDecision = { status: 'apply'; changes: JournalPairChange[] } | { status: 'complete' } | { status: 'conflict' };

function isRevision(value: any): value is JournalRevision {
	return !!value && typeof value === 'object' && !Array.isArray(value) && Number.isSafeInteger(value.clock)
		&& value.clock >= 0 && value.clock < Number.MAX_SAFE_INTEGER && typeof value.writer === 'string';
}
function sameRevision(left: JournalRevision | null, right: JournalRevision | null): boolean {
	return left && right ? left.clock === right.clock && left.writer === right.writer : left === right;
}
function compareRevision(left: JournalRevision | null, right: JournalRevision | null): number {
	if (!left && !right) return 0;
	if (!left) return -1;
	if (!right) return 1;
	return left.clock !== right.clock ? (left.clock > right.clock ? 1 : -1) : left.writer.localeCompare(right.writer);
}
function isPairRevision(value: unknown): boolean {
	if (typeof value !== 'string') return false;
	try {
		const entries = JSON.parse(value);
		return Array.isArray(entries) && entries.every(entry => Array.isArray(entry) && entry.length === 3
			&& typeof entry[0] === 'string' && isRevision(entry[1]) && typeof entry[2] === 'boolean');
	} catch { return false; }
}
function isPair(value: any): value is PairRecord | null {
	if (value === null) return true;
	return !!value && typeof value === 'object' && !Array.isArray(value)
		&& isValidStoredRule({ type: 'handle', value: value.handle }) && value.handle === value.handle.trim()
		&& typeof value.ucid === 'string' && (!value.ucid || (isChannelId(value.ucid) && value.ucid === value.ucid.trim()))
		&& (value.verifiedAt === null || (Number.isSafeInteger(value.verifiedAt) && value.verifiedAt > 0))
		&& ['verified', 'stale', 'mismatch', 'unverified'].includes(value.status) && typeof value.source === 'string'
		&& (value.lastResolvedUcid === null || (typeof value.lastResolvedUcid === 'string' && isChannelId(value.lastResolvedUcid) && value.lastResolvedUcid === value.lastResolvedUcid.trim()))
		&& (value.lastError === null || typeof value.lastError === 'string');
}
export type JournalPairEntry = { key: string; revision: JournalRevision; deleted: boolean; item: PairRecord | null };

export function groupJournalPairEntries(entries: JournalPairEntry[], caseSensitive: boolean): Map<string | null, JournalPairEntry[]> {
	const groups = new Map<string | null, JournalPairEntry[]>();
	for (const entry of entries) {
		const key = entry.item ? getHandleCompareKey(entry.item.handle, caseSensitive) : entry.key;
		const group = groups.get(key);
		if (group) group.push(entry);
		else groups.set(key, [entry]);
	}
	return groups;
}

export function createPairFingerprint(entries: JournalPairEntry[]): string | null {
	if (!Array.isArray(entries)) return null;
	const keys = new Set<string>();
	const canonical: Array<[string, JournalRevision, boolean, PairRecord | null]> = [];
	for (const entry of entries) {
		if (!entry || typeof entry.key !== 'string' || !entry.key || keys.has(entry.key) || !isRevision(entry.revision)
			|| typeof entry.deleted !== 'boolean' || !isPair(entry.item) || (!entry.deleted && !entry.item)) return null;
		keys.add(entry.key);
		const item = entry.item ? {
			handle: entry.item.handle, ucid: entry.item.ucid, verifiedAt: entry.item.verifiedAt,
			status: entry.item.status === 'stale' ? 'verified' : entry.item.status, source: entry.item.source,
			lastResolvedUcid: entry.item.lastResolvedUcid, lastError: entry.item.lastError
		} as PairRecord : null;
		canonical.push([entry.key, { clock: entry.revision.clock, writer: entry.revision.writer }, entry.deleted, item]);
	}
	canonical.sort((left, right) => left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0);
	return JSON.stringify(canonical);
}

function isFingerprint(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	try {
		const entries = JSON.parse(value);
		if (!Array.isArray(entries)) return false;
		const decoded = entries.map(entry => Array.isArray(entry) && entry.length === 4
			? { key: entry[0], revision: entry[1], deleted: entry[2], item: entry[3] } : null);
		if (decoded.some(entry => !entry)) return false;
		return createPairFingerprint(decoded as JournalPairEntry[]) === value;
	} catch { return false; }
}

export function createRuleFingerprint(entries: JournalRuleChange[]): string | null {
	if (!Array.isArray(entries)) return null;
	const keys = new Set<string>();
	const canonical: Array<[string, JournalRevision, boolean, BlockItem | null]> = [];
	for (const entry of entries) {
		if (!entry || typeof entry.key !== 'string' || !isValidStoredKey(entry.key) || keys.has(entry.key)
			|| !isRevision(entry.revision) || typeof entry.deleted !== 'boolean'
			|| !(entry.item === null || isValidStoredRule(entry.item)) || (!entry.deleted && !entry.item)
			|| (entry.item && getItemKey(entry.item) !== entry.key)) return null;
		keys.add(entry.key);
		const item = entry.item ? { type: entry.item.type, value: entry.item.value, ...(entry.item.type === 'regex' ? { flags: entry.item.flags || '' } : {}) } : null;
		canonical.push([entry.key, { clock: entry.revision.clock, writer: entry.revision.writer }, entry.deleted, item]);
	}
	canonical.sort((left, right) => left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0);
	return JSON.stringify(canonical);
}

function isRuleFingerprint(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	try {
		const entries = JSON.parse(value);
		if (!Array.isArray(entries)) return false;
		const decoded = entries.map(entry => Array.isArray(entry) && entry.length === 4
			? { key: entry[0], revision: entry[1], deleted: entry[2], item: entry[3] } : null);
		if (decoded.some(entry => !entry)) return false;
		return createRuleFingerprint(decoded as JournalRuleChange[]) === value;
	} catch { return false; }
}

function sameRule(left: BlockItem | null, right: BlockItem | null): boolean {
	if (!left || !right) return left === right;
	return left.type === right.type && left.value === right.value && (left.flags || '') === (right.flags || '');
}
function samePair(left: PairRecord | null, right: PairRecord | null): boolean {
	if (!left || !right) return left === right;
	const comparableStatus = (status: string) => status === 'stale' ? 'verified' : status;
	return left.handle === right.handle && left.ucid === right.ucid && left.verifiedAt === right.verifiedAt
		&& comparableStatus(left.status) === comparableStatus(right.status) && left.source === right.source
		&& left.lastResolvedUcid === right.lastResolvedUcid && left.lastError === right.lastError;
}
export function isValidJournalOperation(value: any): value is JournalOperation {
	if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1
		|| typeof value.id !== 'string' || !value.id || !['remove', 'clear', 'rename', 'import'].includes(value.kind)
		|| !['prepared', 'pairs-applied'].includes(value.phase) || typeof value.caseSensitive !== 'boolean' || (value.exactPairHandles !== undefined && value.exactPairHandles !== true)
		|| !(value.previousBlockClear === null || isRevision(value.previousBlockClear)) || !(value.blockClear === null || isRevision(value.blockClear)) || !(value.pairClear === null || isRevision(value.pairClear))
		|| !(value.targetPairClear === null || isRevision(value.targetPairClear))
		|| !isFingerprint(value.pairFingerprint) || !isFingerprint(value.targetPairFingerprint) || !isRuleFingerprint(value.previousRuleFingerprint) || !isRuleFingerprint(value.targetRuleFingerprint)
		|| (value.kind === 'clear' ? value.targetPairClear === null || compareRevision(value.targetPairClear, value.pairClear) <= 0 : value.targetPairClear !== null || !sameRevision(value.previousBlockClear, value.blockClear))
		|| !Array.isArray(value.previousRules) || !value.previousRules.every(isValidStoredRule)
		|| !Array.isArray(value.targetRules) || !value.targetRules.every(isValidStoredRule)
		|| !Array.isArray(value.rules) || !Array.isArray(value.pairs)) return false;
	const toMap = (items: BlockItem[]) => new Map(items.map(item => [getItemKey(item), item]));
	const before = toMap(value.previousRules), after = toMap(value.targetRules);
	if (before.size !== value.previousRules.length || after.size !== value.targetRules.length) return false;
	const changed = new Set(Array.from(new Set([...before.keys(), ...after.keys()])).filter(key => key && !sameRule(before.get(key) || null, after.get(key) || null)));
	if (value.kind === 'clear') {
		if (after.size || value.rules.length || (before.size > 0 && compareRevision(value.blockClear, value.previousBlockClear) <= 0)) return false;
	}
	const keys = new Set<string>();
	for (const rule of value.rules) {
		if (!rule || typeof rule.key !== 'string' || !changed.has(rule.key) || keys.has(rule.key) || !isRevision(rule.revision)
			|| typeof rule.deleted !== 'boolean' || !(rule.item === null || isValidStoredRule(rule.item))
			|| (rule.item && getItemKey(rule.item) !== rule.key) || (after.has(rule.key) ? rule.deleted || !sameRule(rule.item, after.get(rule.key) || null) : !rule.deleted)) return false;
		keys.add(rule.key);
	}
	if (value.kind !== 'clear' && keys.size !== changed.size) return false;
	const decodeRules = (fingerprint: string) => new Map<string, JournalRuleChange>((JSON.parse(fingerprint) as any[]).map(entry => [entry[0], { key: entry[0], revision: entry[1], deleted: entry[2], item: entry[3] }]));
	const oldEntries = decodeRules(value.previousRuleFingerprint), newEntries = decodeRules(value.targetRuleFingerprint);
	const visibleRules = (entries: Map<string, JournalRuleChange>, clear: JournalRevision | null) => new Map(Array.from(entries.values()).filter(entry => !entry.deleted && entry.item && compareRevision(entry.revision, clear) > 0).map(entry => [entry.key, entry.item]));
	const sameRuleMap = (expected: Map<string | null, BlockItem>, actual: Map<string, BlockItem | null>) => expected.size === actual.size && Array.from(expected).every(([key, item]) => !!key && sameRule(item, actual.get(key) || null));
	if (!sameRuleMap(before, visibleRules(oldEntries, value.previousBlockClear)) || !sameRuleMap(after, visibleRules(newEntries, value.blockClear))) return false;
	const plannedRules = new Map<string, JournalRuleChange>(value.rules.map((rule: JournalRuleChange) => [rule.key, rule]));
	for (const key of new Set([...oldEntries.keys(), ...newEntries.keys()])) {
		const oldEntry = oldEntries.get(key), newEntry = newEntries.get(key);
		if (!keys.has(key)) {
			if (!oldEntry || !newEntry || !sameRevision(oldEntry.revision, newEntry.revision) || oldEntry.deleted !== newEntry.deleted || !sameRule(oldEntry.item, newEntry.item)) return false;
		} else {
			const expected = plannedRules.get(key);
			if (!newEntry || !expected || !sameRevision(newEntry.revision, expected.revision) || newEntry.deleted !== expected.deleted || !sameRule(newEntry.item, expected.item)
				|| (oldEntry && compareRevision(newEntry.revision, oldEntry.revision) <= 0)) return false;
		}
	}

	const handles = new Set<string>();
	for (const change of value.pairs) {
		if (!change || !isValidStoredRule({ type: 'handle', value: change.handle }) || change.handle !== change.handle.trim()
			|| !isPairRevision(change.previousRevision) || handles.has(change.handle) || !isPair(change.previous) || !isPair(change.target)
			|| (change.previous && getHandleCompareKey(change.previous.handle, value.exactPairHandles || value.caseSensitive) !== getHandleCompareKey(change.handle, value.exactPairHandles || value.caseSensitive))
			|| (change.target && getHandleCompareKey(change.target.handle, value.exactPairHandles || value.caseSensitive) !== getHandleCompareKey(change.handle, value.exactPairHandles || value.caseSensitive))) return false;
		handles.add(change.handle);
	}
	const decodePairs = (fingerprint: string): JournalPairEntry[] => (JSON.parse(fingerprint) as any[]).map(entry => ({ key: entry[0], revision: entry[1], deleted: entry[2], item: entry[3] }));
	const oldPairs = decodePairs(value.pairFingerprint), newPairs = decodePairs(value.targetPairFingerprint);
	if (value.kind === 'clear' && (value.pairFingerprint !== value.targetPairFingerprint
		|| newPairs.some(entry => !entry.deleted && entry.item && compareRevision(entry.revision, value.targetPairClear) > 0))) return false;
	const exact = value.exactPairHandles || value.caseSensitive;
	const pairKey = (handle: string) => getHandleCompareKey(handle, exact);
	const oldGroups = groupJournalPairEntries(oldPairs, exact);
	const newGroups = groupJournalPairEntries(newPairs, exact);
	const activePairs = (entries: JournalPairEntry[], clear: JournalRevision | null) => entries
		.filter(entry => !entry.deleted && entry.item && compareRevision(entry.revision, clear) > 0)
		.map(entry => entry.item!);
	for (const change of value.pairs as JournalPairChange[]) {
		const key = pairKey(change.handle);
		const beforeEntries = oldGroups.get(key) || [];
		const beforeMatches = activePairs(beforeEntries, value.pairClear);
		const afterMatches = activePairs(newGroups.get(key) || [], value.kind === 'clear' ? value.targetPairClear : value.pairClear);
		const revision = JSON.stringify(beforeEntries.map(entry => [entry.key, entry.revision, entry.deleted]));
		if (beforeMatches.length > 1 || afterMatches.length > 1 || revision !== change.previousRevision
			|| !samePair(beforeMatches[0] || null, change.previous) || !samePair(afterMatches[0] || null, change.target)) return false;
	}
	if (value.kind !== 'clear') {
		const oldEntries = new Map(oldPairs.map(entry => [entry.key, entry]));
		const newEntries = new Map(newPairs.map(entry => [entry.key, entry]));
		const changedHandles = new Set((value.pairs as JournalPairChange[]).map(change => pairKey(change.handle)));
		for (const key of new Set([...oldEntries.keys(), ...newEntries.keys()])) {
			const beforeEntry = oldEntries.get(key), afterEntry = newEntries.get(key);
			if (beforeEntry && afterEntry && sameRevision(beforeEntry.revision, afterEntry.revision) && beforeEntry.deleted === afterEntry.deleted && samePair(beforeEntry.item, afterEntry.item)) continue;
			if (!afterEntry || (beforeEntry && compareRevision(afterEntry.revision, beforeEntry.revision) <= 0)) return false;
			if ((!beforeEntry?.item || !changedHandles.has(pairKey(beforeEntry.item.handle))) && (!afterEntry.item || !changedHandles.has(pairKey(afterEntry.item.handle)))) return false;
		}
	}
	return true;
}
export function decideJournalRecovery(operation: JournalOperation, state: JournalRecoveryState): JournalRecoveryDecision {
	if (!isValidJournalOperation(operation) || state.caseSensitive !== operation.caseSensitive || !sameRevision(state.blockClear, operation.blockClear)) return { status: 'conflict' };
	if (!isRuleFingerprint(state.ruleFingerprint) || state.ruleFingerprint !== operation.targetRuleFingerprint) return { status: 'conflict' };
	const beforePairs = state.pairFingerprint === operation.pairFingerprint;
	const targetPairs = state.pairFingerprint === operation.targetPairFingerprint;
	if (!isFingerprint(state.pairFingerprint) || (!beforePairs && !targetPairs)) return { status: 'conflict' };
	const ownClear = operation.kind === 'clear' && sameRevision(state.pairClear, operation.targetPairClear);
	if (!ownClear && !sameRevision(state.pairClear, operation.pairClear)) return { status: 'conflict' };
	for (const rule of operation.rules) {
		const current = state.ruleEntries.get(rule.key);
		if (!current || !sameRevision(current.revision, rule.revision) || current.deleted !== rule.deleted || !sameRule(current.item, rule.item)) return { status: 'conflict' };
	}
	const changes: JournalPairChange[] = [];
	for (const change of operation.pairs) {
		const current = state.pairs.get(change.handle) || { revision: '[]', value: null };
		if (samePair(current.value, change.target)) continue;
		if (ownClear || current.revision !== change.previousRevision || !samePair(current.value, change.previous)) return { status: 'conflict' };
		changes.push(change);
	}
	if (operation.phase === 'pairs-applied' && (changes.length > 0 || !targetPairs || (operation.kind === 'clear' && !ownClear))) return { status: 'conflict' };
	if (changes.length && !beforePairs) return { status: 'conflict' };
	return changes.length || !targetPairs || (operation.kind === 'clear' && !ownClear) ? { status: 'apply', changes } : { status: 'complete' };
}
