import { isValidV2Snapshot } from './04a-storage-validation.ts';
import { isValidV3Snapshot, migrateV2Snapshot, type V3Snapshot } from './04c-storage-v3-schema.ts';
import type { JournalRevision } from './04b-storage-v3-journal.ts';

export type V3BridgeIO = { read: (key: string) => unknown; write: (key: string, value: unknown) => void };
export type V3BridgeResult = { status: 'committed' | 'pending' | 'conflict' | 'failed-before-commit'; error?: unknown };

function compare(left: JournalRevision | null, right: JournalRevision | null): number {
	if (!left && !right) return 0;
	if (!left) return -1;
	if (!right) return 1;
	return left.clock !== right.clock ? (left.clock > right.clock ? 1 : -1) : left.writer.localeCompare(right.writer);
}

function coversV2(target: V3Snapshot, current: unknown): boolean {
	if (current === undefined) return true;
	if (!isValidV2Snapshot(current)) return false;
	const source = migrateV2Snapshot(current);
	const sourceClock = (current as { sync?: { clock?: number }; updatedAt?: number }).sync?.clock
		?? (current as { updatedAt?: number }).updatedAt ?? 0;
	if (!source || sourceClock > target.sync.clock || compare(source.sync.clear, target.sync.clear) > 0) return false;
	for (const [key, entry] of Object.entries(source.sync.entries)) {
		if (compare(entry.revision, target.sync.clear) <= 0) continue;
		const expected = target.sync.entries[key];
		if (!expected) return false;
		const order = compare(expected.revision, entry.revision);
		if (order < 0 || (order === 0 && (expected.deleted !== entry.deleted
			|| JSON.stringify(expected.item || null) !== JSON.stringify(entry.item || null)))) return false;
	}
	return true;
}

export function projectV2(snapshot: V3Snapshot) {
	return { version: 2, updatedAt: snapshot.updatedAt, items: snapshot.items, sync: snapshot.sync };
}

export function recoverV3Projection(io: V3BridgeIO): V3BridgeResult {
	let snapshot: unknown;
	try { snapshot = io.read('blocked_v3'); } catch (error) { return { status: 'failed-before-commit', error }; }
	if (!isValidV3Snapshot(snapshot)) return { status: 'failed-before-commit', error: new Error('Invalid v3 snapshot') };
	const initial = JSON.stringify(snapshot);
	let current: unknown;
	try { current = io.read('blocked_v2'); } catch (error) { return { status: 'pending', error }; }
	if (!coversV2(snapshot, current)) return { status: 'conflict' };
	try {
		if (JSON.stringify(io.read('blocked_v2')) !== JSON.stringify(current)) return { status: 'conflict' };
		if (JSON.stringify(io.read('blocked_v3')) !== initial) return { status: 'conflict' };
		const projection = projectV2(snapshot);
		const projected = JSON.stringify(projection);
		if (JSON.stringify(current) !== projected) io.write('blocked_v2', projection);
		if (JSON.stringify(io.read('blocked_v2')) !== projected || JSON.stringify(io.read('blocked_v3')) !== initial) return { status: 'conflict' };
		if (snapshot.bridge.operation !== null) return { status: 'pending' };
		if (!snapshot.bridge.pending) return { status: 'committed' };
		if (JSON.stringify(io.read('blocked_v2')) !== projected) return { status: 'conflict' };
		const completed = { ...snapshot, bridge: { ...snapshot.bridge, pending: false } };
		io.write('blocked_v3', completed);
		if (JSON.stringify(io.read('blocked_v3')) !== JSON.stringify(completed)) return { status: 'pending' };
		if (JSON.stringify(io.read('blocked_v2')) !== projected) return { status: 'conflict' };
		return { status: 'committed' };
	} catch (error) { return { status: 'pending', error }; }
}
