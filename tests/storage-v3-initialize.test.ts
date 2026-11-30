import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeV3 } from '../src/04e-storage-v3-initialize.ts';
import { recoverV3Projection } from '../src/04d-storage-v3-bridge.ts';

function fixture(entries: Array<[string, unknown]> = []) {
	const store = new Map(entries);
	const io = { read: (key: string) => store.get(key), write: (key: string, value: unknown) => { store.set(key, structuredClone(value)); } };
	return { store, io };
}

test('initializes v3 from validated v1 and legacy sources without modifying them', () => {
	const v1 = { version: 1, handles: ['@alpha'] };
	const { store, io } = fixture([['blockedHandles_v1', v1], ['blockedHandles', ['@beta']]]);
	assert.equal(initializeV3(io).status, 'pending');
	assert.deepEqual((store.get('blocked_v3') as any).items.map((item: any) => item.value).sort(), ['@alpha', '@beta']);
	assert.deepEqual(store.get('blockedHandles_v1'), v1);
	assert.equal(recoverV3Projection(io).status, 'committed');
	assert.equal(initializeV3(io).status, 'pending');
});

test('v2 takes precedence over obsolete v1 and preserves empty state', () => {
	const v2 = { version: 2, updatedAt: 0, items: [] };
	const { store, io } = fixture([['blocked_v2', v2], ['blockedHandles_v1', { version: 1, handles: ['@old'] }]]);
	assert.equal(initializeV3(io).status, 'pending');
	assert.deepEqual((store.get('blocked_v3') as any).items, []);
	assert.deepEqual(store.get('blocked_v2'), v2);
});

test('unneeded legacy read failures cannot block a valid v2 or v3 snapshot', () => {
	const { io } = fixture([['blocked_v2', { version: 2, updatedAt: 0, items: [] }]]);
	const read = io.read;
	io.read = key => { if (key.startsWith('blockedHandles')) throw new Error('old store unavailable'); return read(key); };
	assert.equal(initializeV3(io).status, 'pending');
	assert.equal(recoverV3Projection(io).status, 'committed');
	assert.equal(initializeV3(io).status, 'pending');
});

test('rejects corrupt and future snapshots without writing', () => {
	for (const entry of [['blocked_v3', { version: 4 }], ['blocked_v2', { version: 4 }], ['blockedHandles_v1', { version: 1, handles: [42] }]] as Array<[string, unknown]>) {
		const { store, io } = fixture([entry]);
		assert.equal(initializeV3(io).status, 'conflict');
		assert.equal(store.has('blocked_v3'), entry[0] === 'blocked_v3');
		assert.deepEqual(store.get(entry[0]), entry[1]);
	}
});

test('detects a peer update before v3 is written', () => {
	const v2 = { version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@alpha' }] };
	const { store, io } = fixture([['blocked_v2', v2]]);
	const read = io.read;
	let count = 0;
	io.read = key => { if (key === 'blocked_v2' && ++count === 2) store.set(key, { ...v2, updatedAt: 2 }); return read(key); };
	assert.equal(initializeV3(io).status, 'conflict');
	assert.equal(store.has('blocked_v3'), false);
});

test('distinguishes read failure before commit from an uncertain write', () => {
	const { store, io } = fixture();
	const read = io.read;
	io.read = () => { throw new Error('read'); };
	assert.equal(initializeV3(io).status, 'failed-before-commit');
	io.read = read;
	io.write = (key, value) => { store.set(key, value); throw new Error('write'); };
	assert.equal(initializeV3(io).status, 'pending');
	assert.equal(store.has('blocked_v3'), true);
});

test('merges a v2 peer update into v3 before projecting', () => {
	const { store, io } = fixture([['blocked_v2', { version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@alpha' }] }]]);
	assert.equal(initializeV3(io).status, 'pending');
	assert.equal(recoverV3Projection(io).status, 'committed');
	store.set('blocked_v2', { version: 2, updatedAt: 2, items: [{ type: 'handle', value: '@beta' }] });
	assert.equal(initializeV3(io).status, 'pending');
	assert.equal(recoverV3Projection(io).status, 'committed');
	assert.deepEqual((store.get('blocked_v3') as any).items.map((item: any) => item.value).sort(), ['@alpha', '@beta']);
});
