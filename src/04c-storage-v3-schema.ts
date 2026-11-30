import { getItemKey, type BlockItem } from './02-utils-i18n.ts';
import { isValidLegacyHandles, isValidV1Snapshot, isValidV2Snapshot } from './04a-storage-validation.ts';
import { createRuleFingerprint, isValidJournalOperation, type JournalOperation, type JournalRevision } from './04b-storage-v3-journal.ts';

type StoredEntry = { revision: JournalRevision; deleted: boolean; item?: BlockItem };
export type V3Snapshot = {
	version: 3;
	updatedAt: number;
	items: BlockItem[];
	sync: { clock: number; clear: JournalRevision | null; entries: Record<string, StoredEntry> };
	bridge: { legacyComplete: true; pending: boolean; operation: JournalOperation | null };
};

const isObject = (value: any): boolean => !!value && typeof value === 'object' && !Array.isArray(value);
function compareRevision(left: JournalRevision | null, right: JournalRevision | null): number {
	if (!left && !right) return 0;
	if (!left) return -1;
	if (!right) return 1;
	return left.clock !== right.clock ? (left.clock > right.clock ? 1 : -1) : left.writer.localeCompare(right.writer);
}

export function isValidV3Snapshot(raw: any): raw is V3Snapshot {
	if (!isObject(raw) || raw.version !== 3 || !isObject(raw.sync) || !isObject(raw.sync.entries)
		|| !Number.isSafeInteger(raw.sync.clock) || raw.sync.clock < 0 || raw.sync.clock >= Number.MAX_SAFE_INTEGER
		|| !isObject(raw.bridge) || raw.bridge.legacyComplete !== true || typeof raw.bridge.pending !== 'boolean'
		|| !(raw.bridge.operation === null || isValidJournalOperation(raw.bridge.operation))
		|| (raw.bridge.operation !== null && !raw.bridge.pending)
		|| !isValidV2Snapshot({ ...raw, version: 2 })) return false;
	if (!Number.isSafeInteger(raw.updatedAt) || raw.updatedAt < 0 || !Object.hasOwn(raw.sync, 'clear')) return false;
	if (raw.sync.clear && raw.sync.clear.clock > raw.sync.clock) return false;
	const active = new Map<string, BlockItem>();
	for (const [key, entry] of Object.entries(raw.sync.entries) as Array<[string, StoredEntry]>) {
		if (!entry.revision || typeof entry.deleted !== 'boolean' || entry.revision.clock > raw.sync.clock
			|| (entry.item && getItemKey(entry.item) !== key)) return false;
		if (!entry.deleted) {
			if (!entry.item) return false;
			if (compareRevision(entry.revision, raw.sync.clear || null) > 0) active.set(key, entry.item);
		}
	}
	const seen = new Set<string>();
	for (const item of raw.items as BlockItem[]) {
		const key = getItemKey(item);
		const stored = key ? active.get(key) : null;
		if (!key || !stored || seen.has(key) || item.type !== stored.type || item.value !== stored.value || (item.flags || '') !== (stored.flags || '')) return false;
		seen.add(key);
	}
	if (seen.size !== active.size) return false;
	if (raw.bridge.operation) {
		const entries = Object.entries(raw.sync.entries).map(([key, entry]: [string, any]) => ({ key, revision: entry.revision, deleted: entry.deleted, item: entry.item || null }));
		if (compareRevision(raw.bridge.operation.blockClear, raw.sync.clear) !== 0
			|| createRuleFingerprint(entries) !== raw.bridge.operation.targetRuleFingerprint) return false;
	}
	return true;
}

export function migrateV2Snapshot(raw: any): V3Snapshot | null {
	if (!isValidV2Snapshot(raw)) return null;
	const fallback = Number(raw.updatedAt) || 0;
	const sync = raw.sync || {};
	const clear = sync.clear ? { clock: sync.clear.clock, writer: sync.clear.writer } : null;
	const entries: Record<string, StoredEntry> = Object.create(null);
	let clock = Math.max(sync.clock ?? fallback, clear?.clock || 0);
	for (const [storedKey, source] of Object.entries(sync.entries || {}) as Array<[string, any]>) {
		const key = getItemKey(source.item) || storedKey;
		const revision = source.revision ? { clock: source.revision.clock, writer: source.revision.writer } : { clock: 0, writer: '' };
		clock = Math.max(clock, revision.clock);
		const current = entries[key];
		const order = compareRevision(revision, current?.revision || null);
		if (!current || order > 0 || (order === 0 && source.deleted === true)) {
			entries[key] = { revision, deleted: source.deleted === true, ...(source.item ? { item: { ...source.item, value: source.item.type === 'regex' ? source.item.value : source.item.value.trim() } } : {}) };
		}
	}
	for (const item of raw.items as BlockItem[]) {
		const key = getItemKey(item);
		if (key && !entries[key]) {
			clock = Math.max(clock, fallback);
			entries[key] = { revision: { clock: fallback, writer: '' }, deleted: false, item: { ...item, value: item.type === 'regex' ? item.value : item.value.trim() } };
		}
	}
	const items = Object.values(entries).filter(entry => !entry.deleted && entry.item && compareRevision(entry.revision, clear) > 0).map(entry => entry.item!);
	const result: V3Snapshot = { version: 3, updatedAt: fallback, items, sync: { clock, clear, entries }, bridge: { legacyComplete: true, pending: true, operation: null } };
	return isValidV3Snapshot(result) ? result : null;
}

export function migrateLegacySources(v1: unknown, legacy: unknown): V3Snapshot | null {
	if (v1 !== undefined && !isValidV1Snapshot(v1)) return null;
	if (legacy !== undefined && !isValidLegacyHandles(legacy)) return null;
	const saved = v1 === undefined ? [] : (v1 as { handles: string[] }).handles;
	const older = legacy === undefined ? [] : Array.isArray(legacy) ? legacy as string[] : String(legacy).split(/[,\n]/).map(value => value.trim()).filter(Boolean);
	return migrateV2Snapshot({ version: 2, updatedAt: 0, items: [...saved, ...older].map(value => ({ type: 'handle', value: value.trim() })) });
}

/** Merge a validated legacy peer by revision without discarding tombstones. */
export function mergeV2IntoV3(target: unknown, source: unknown): V3Snapshot | null {
	if (!isValidV3Snapshot(target)) return null;
	const incoming = migrateV2Snapshot(source);
	if (!incoming) return null;
	const entries = { ...target.sync.entries };
	let changed = false;
	for (const [key, entry] of Object.entries(incoming.sync.entries)) {
		const existing = entries[key];
		const order = compareRevision(entry.revision, existing?.revision || null);
		if (!existing || order > 0) { entries[key] = entry; changed = true; }
		else if (order === 0 && (entry.deleted !== existing.deleted
			|| entry.item?.type !== existing.item?.type || entry.item?.value !== existing.item?.value
			|| (entry.item?.flags || '') !== (existing.item?.flags || ''))) return null;
	}
	const clear = compareRevision(incoming.sync.clear, target.sync.clear) > 0 ? incoming.sync.clear : target.sync.clear;
	if (compareRevision(clear, target.sync.clear) !== 0) changed = true;
	const clock = Math.max(target.sync.clock, incoming.sync.clock);
	if (clock !== target.sync.clock) changed = true;
	if (!changed) return target;
	// A pending pair operation describes an exact rule state; do not invalidate it.
	if (target.bridge.operation) return null;
	const items = Object.values(entries).filter(entry => !entry.deleted && entry.item && compareRevision(entry.revision, clear) > 0).map(entry => entry.item!);
	const result: V3Snapshot = { ...target, updatedAt: Math.max(target.updatedAt, incoming.updatedAt), items,
		sync: { clock, clear, entries }, bridge: { ...target.bridge, pending: true } };
	return isValidV3Snapshot(result) ? result : null;
}
