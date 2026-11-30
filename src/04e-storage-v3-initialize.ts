import { isValidV3Snapshot, mergeV2IntoV3, migrateLegacySources, migrateV2Snapshot } from './04c-storage-v3-schema.ts';
import type { V3BridgeIO, V3BridgeResult } from './04d-storage-v3-bridge.ts';

/** Prepare a durable v3 snapshot without modifying legacy sources. */
export function initializeV3(io: V3BridgeIO): V3BridgeResult {
	const keys = ['blocked_v3', 'blocked_v2'];
	let values: unknown[];
	try {
		values = keys.map(key => io.read(key));
		if (values[0] === undefined && values[1] === undefined) {
			keys.push('blockedHandles_v1', 'blockedHandles');
			values.push(io.read(keys[2]), io.read(keys[3]));
		}
	} catch (error) { return { status: 'failed-before-commit', error }; }
	const [v3, v2, v1, legacy] = values;
	let next;
	if (v3 !== undefined) {
		if (!isValidV3Snapshot(v3)) return { status: 'conflict' };
		next = v2 === undefined ? v3 : mergeV2IntoV3(v3, v2);
	} else if (v2 !== undefined) next = migrateV2Snapshot(v2);
	else next = migrateLegacySources(v1, legacy);
	if (!next) return { status: 'conflict' };
	// Even an acknowledged v3 snapshot requires a fresh projection check.
	if (next === v3) return { status: 'pending' };
	try {
		for (let index = 0; index < keys.length; index++) {
			if (JSON.stringify(io.read(keys[index])) !== JSON.stringify(values[index])) return { status: 'conflict' };
		}
	} catch (error) { return { status: 'failed-before-commit', error }; }
	try {
		io.write('blocked_v3', next);
		if (JSON.stringify(io.read('blocked_v3')) !== JSON.stringify(next)) return { status: 'conflict' };
		return { status: 'pending' };
	} catch (error) {
		// A write may have succeeded before throwing; recovery must inspect durable state.
		return { status: 'pending', error };
	}
}
