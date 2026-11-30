import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidV3Snapshot, mergeV2IntoV3, migrateLegacySources, migrateV2Snapshot } from '../src/04c-storage-v3-schema.ts';

test('legacy peer merge preserves independent changes', () => {
	const a = migrateV2Snapshot({ version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@alpha' }] });
	const b = { version: 2, updatedAt: 2, items: [{ type: 'handle', value: '@beta' }] };
	const merged = mergeV2IntoV3(a, b);
	assert.deepEqual(merged?.items.map(item => item.value).sort(), ['@alpha', '@beta']);
	assert.equal(merged?.bridge.pending, true);
	assert.deepEqual(a?.items.map(item => item.value), ['@alpha']);
});

test('legacy peer merge preserves newer deletion and global clear revisions', () => {
	const alpha = { type: 'handle', value: '@alpha' };
	const beta = { type: 'handle', value: '@beta' };
	const revision = (clock: number) => ({ clock, writer: 'peer' });
	const initial = migrateV2Snapshot({ version: 2, updatedAt: 3, items: [alpha, beta], sync: {
		clock: 3, clear: null, entries: {
			'h:@alpha': { revision: revision(1), deleted: false, item: alpha },
			'h:@beta': { revision: revision(3), deleted: false, item: beta }
		}
	} });
	const peer = { version: 2, updatedAt: 4, items: [], sync: {
		clock: 4, clear: revision(2), entries: {
			'h:@beta': { revision: revision(4), deleted: true, item: beta }
		}
	} };
	const merged = mergeV2IntoV3(initial, peer);
	assert.deepEqual(merged?.items, []);
	assert.deepEqual(merged?.sync.clear, revision(2));
	assert.equal(merged?.sync.entries['h:@beta'].deleted, true);
	assert.deepEqual(merged?.sync.entries['h:@alpha'].revision, revision(1));
});

test('legacy peer merge is idempotent and rejects malformed snapshots', () => {
	const source = { version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@alpha' }] };
	const snapshot = migrateV2Snapshot(source);
	assert.equal(mergeV2IntoV3(snapshot, source), snapshot);
	assert.equal(mergeV2IntoV3(snapshot, { version: 9, items: [] }), null);
	assert.equal(mergeV2IntoV3({ version: 9 }, source), null);
});

test('legacy peer merge rejects a different value at an identical revision', () => {
	const a = migrateV2Snapshot({ version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@alpha' }] });
	const peer = { version: 2, updatedAt: 1, items: [], sync: { clock: 1, clear: null, entries: {
		'h:@alpha': { revision: { clock: 1, writer: '' }, deleted: true, item: { type: 'handle', value: '@alpha' } }
	} } };
	assert.equal(mergeV2IntoV3(a, peer), null);
});

test('v2 migration preserves tombstones, revisions, clear and case variants', () => {
	const source = {
		version: 2, updatedAt: 100,
		items: [{ type: 'handle', value: '@Foo' }, { type: 'handle', value: '@foo' }],
		sync: { clock: 9, clear: { clock: 2, writer: 'old' }, entries: {
			'h:@Foo': { item: { type: 'handle', value: '@Foo' }, revision: { clock: 4, writer: 'old' } },
			'h:@foo': { item: { type: 'handle', value: '@foo' }, revision: { clock: 5, writer: 'old' } },
			'h:@deleted': { deleted: true, revision: { clock: 9, writer: 'old' } }
		} }
	};
	const before = JSON.stringify(source);
	const migrated = migrateV2Snapshot(source);
	if (!migrated) throw new Error('Expected a valid migration');
	assert.equal(migrated.version, 3);
	assert.equal(migrated.sync.entries['h:@deleted'].deleted, true);
	assert.deepEqual(migrated.sync.clear, source.sync.clear);
	assert.equal(migrated.sync.entries['h:@Foo'].revision.clock, 4);
	assert.equal(migrated.sync.entries['h:@foo'].revision.clock, 5);
	assert.equal(migrated.bridge.pending, true);
	assert.equal(isValidV3Snapshot(migrated), true);
	assert.equal(JSON.stringify(source), before);
});

test('legacy v2 snapshots without sync receive stable fallback revisions', () => {
	const old = { version: 2, updatedAt: 42, items: [{ type: 'handle', value: '@old' }] };
	assert.deepEqual(migrateV2Snapshot(old), migrateV2Snapshot(old));
	assert.equal(migrateV2Snapshot(old)?.sync.entries['h:@old'].revision.clock, 42);
});

test('invalid or future persisted v3 snapshots and invalid v2 input are rejected', () => {
	assert.equal(migrateV2Snapshot({ version: 9, items: [] }), null);
	for (const raw of [null, {}, { version: 3, items: [] }, { version: 9, items: [], sync: {}, bridge: {} }]) {
		assert.equal(isValidV3Snapshot(raw), false);
	}
});

test('v3 validation rejects missing revisions, inconsistent clocks and mismatched items', () => {
	const valid = migrateV2Snapshot({ version: 2, updatedAt: 42, items: [{ type: 'handle', value: '@old' }] });
	if (!valid) throw new Error('Expected a valid migration');
	const entry = valid.sync.entries['h:@old'];
	for (const invalid of [
		{ ...valid, sync: { ...valid.sync, clock: 1 } },
		{ ...valid, sync: { ...valid.sync, entries: { 'h:@old': { ...entry, revision: undefined } } } },
		{ ...valid, items: [{ type: 'handle', value: '@other' }] },
		{ ...valid, items: [] }
	]) assert.equal(isValidV3Snapshot(invalid), false);
});

test('v2 migration preserves meaningful whitespace in regex patterns', () => {
	const source = { version: 2, updatedAt: 1, items: [{ type: 'regex', value: '^@promo ', flags: '' }] };
	const migrated = migrateV2Snapshot(source);
	assert.equal(migrated?.items[0].value, '^@promo ');
});


test('v1 and older legacy handles migrate together without losing case variants', () => {
	const result = migrateLegacySources({ version: 1, handles: ['@Mixed', '@mixed'] }, '@legacy,@other');
	if (!result) throw new Error('Expected valid legacy migration');
	assert.deepEqual(result.items.map(item => item.value).sort(), ['@Mixed', '@legacy', '@mixed', '@other']);
	assert.equal(result.version, 3);
	assert.equal(result.bridge.legacyComplete, true);
});

test('invalid v1 or legacy sources reject migration without mutating input', () => {
	const source = { version: 1, handles: ['@valid', 'invalid'] };
	const before = JSON.stringify(source);
	assert.equal(migrateLegacySources(source, ['@legacy']), null);
	assert.equal(migrateLegacySources({ version: 1, handles: ['@valid'] }, ['@legacy', 123]), null);
	assert.equal(JSON.stringify(source), before);
});

test('a pending journal must describe the v3 rules actually stored beside it', () => {
	const snapshot = migrateV2Snapshot({ version: 2, updatedAt: 42, items: [{ type: 'handle', value: '@old' }] });
	if (!snapshot) throw new Error('Expected valid snapshot');
	const operation = {
		version: 1, id: 'op-1', kind: 'remove', phase: 'prepared', caseSensitive: false,
		previousBlockClear: null, blockClear: null, pairClear: null, targetPairClear: null,
		pairFingerprint: '[]', targetPairFingerprint: '[]', previousRuleFingerprint: '[]', targetRuleFingerprint: '[]',
		previousRules: [], targetRules: [], rules: [], pairs: []
	};
	assert.equal(isValidV3Snapshot({ ...snapshot, bridge: { ...snapshot.bridge, operation } }), false);
});
