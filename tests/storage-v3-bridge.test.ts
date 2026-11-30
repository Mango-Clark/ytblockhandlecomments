import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateV2Snapshot } from '../src/04c-storage-v3-schema.ts';
import { recoverV3Projection } from '../src/04d-storage-v3-bridge.ts';

function fixture() {
	const v2 = { version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@alpha' }] };
	const v3 = migrateV2Snapshot(v2);
	if (!v3) throw new Error('Expected migration');
	const store = new Map<string, any>([['blocked_v2', v2], ['blocked_v3', v3]]);
	const io = { read: (key: string) => store.get(key), write: (key: string, value: any) => { store.set(key, structuredClone(value)); } };
	return { store, io };
}

test('pending v3 projection writes a v2-compatible snapshot and acknowledges it', () => {
	const { store, io } = fixture();
	assert.equal(recoverV3Projection(io).status, 'committed');
	assert.equal(store.get('blocked_v2').version, 2);
	assert.equal(store.get('blocked_v2').items[0].value, '@alpha');
	assert.equal(store.get('blocked_v3').bridge.pending, false);
});

test('projection write failure leaves the durable v3 pending marker intact', () => {
	const { store, io } = fixture();
	const write = io.write;
	io.write = (key, value) => { if (key === 'blocked_v2') throw new Error('quota'); write(key, value); };
	assert.equal(recoverV3Projection(io).status, 'pending');
	assert.equal(store.get('blocked_v3').bridge.pending, true);
});

test('a newer v2 snapshot is never overwritten by an older pending v3 snapshot', () => {
	const { store, io } = fixture();
	const peer = { version: 2, updatedAt: 2, items: [{ type: 'handle', value: '@alpha' }, { type: 'handle', value: '@peer' }] };
	store.set('blocked_v2', peer);
	assert.equal(recoverV3Projection(io).status, 'conflict');
	assert.deepEqual(store.get('blocked_v2'), peer);
	assert.equal(store.get('blocked_v3').bridge.pending, true);
});

test('a v2 change between reads is detected before projection', () => {
	const { store, io } = fixture();
	const peer = { version: 2, updatedAt: 2, items: [{ type: 'handle', value: '@peer' }] };
	const read = io.read;
	let reads = 0;
	io.read = key => { if (key === 'blocked_v2' && ++reads === 2) store.set(key, peer); return read(key); };
	assert.equal(recoverV3Projection(io).status, 'conflict');
	assert.deepEqual(store.get('blocked_v2'), peer);
});

test('a v3 change after projection is not overwritten by acknowledgement', () => {
	const { store, io } = fixture();
	const write = io.write;
	const peer = structuredClone(store.get('blocked_v3'));
	peer.updatedAt = 99;
	io.write = (key, value) => { write(key, value); if (key === 'blocked_v2') store.set('blocked_v3', peer); };
	assert.equal(recoverV3Projection(io).status, 'conflict');
	assert.deepEqual(store.get('blocked_v3'), peer);
});

test('an invalid v2 snapshot is preserved and does not clear pending v3', () => {
	const { store, io } = fixture();
	const bad = { version: 9, items: [] };
	store.set('blocked_v2', bad);
	assert.equal(recoverV3Projection(io).status, 'conflict');
	assert.deepEqual(store.get('blocked_v2'), bad);
	assert.equal(store.get('blocked_v3').bridge.pending, true);
});

test('a newer v2 synchronization clock cannot be overwritten even with identical rules', () => {
	const { store, io } = fixture();
	const peer = { version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@alpha' }], sync: { clock: 999, clear: null, entries: { 'h:@alpha': { revision: { clock: 1, writer: '' }, deleted: false, item: { type: 'handle', value: '@alpha' } } } } };
	store.set('blocked_v2', peer);
	assert.equal(recoverV3Projection(io).status, 'conflict');
	assert.deepEqual(store.get('blocked_v2'), peer);
});

test('a silently dropped projection never acknowledges pending work', () => {
	const { store, io } = fixture();
	const original = structuredClone(store.get('blocked_v2'));
	const write = io.write;
	io.write = (key, value) => { if (key !== 'blocked_v2') write(key, value); };
	assert.equal(recoverV3Projection(io).status, 'conflict');
	assert.deepEqual(store.get('blocked_v2'), original);
	assert.equal(store.get('blocked_v3').bridge.pending, true);
});

test('a peer write during acknowledgement reports conflict on this and the next recovery', () => {
	const { store, io } = fixture();
	const peer = { version: 2, updatedAt: 2, items: [{ type: 'handle', value: '@peer' }] };
	const write = io.write;
	io.write = (key, value) => { write(key, value); if (key === 'blocked_v3' && !value.bridge.pending) store.set('blocked_v2', peer); };
	assert.equal(recoverV3Projection(io).status, 'conflict');
	assert.deepEqual(store.get('blocked_v2'), peer);
	assert.equal(recoverV3Projection(io).status, 'conflict');
});

test('a peer v3 commit before projection prevents the stale projection', () => {
	const { store, io } = fixture();
	const original = structuredClone(store.get('blocked_v2'));
	const read = io.read;
	let reads = 0;
	io.read = key => {
		if (key === 'blocked_v3' && ++reads === 2) {
			const peer = structuredClone(store.get(key));
			peer.updatedAt = 99;
			store.set(key, peer);
		}
		return read(key);
	};
	assert.equal(recoverV3Projection(io).status, 'conflict');
	assert.deepEqual(store.get('blocked_v2'), original);
});

test('a failed post-ack read is checked again on restart even without pending marker', () => {
	const { store, io } = fixture();
	const peer = { version: 2, updatedAt: 2, items: [{ type: 'handle', value: '@peer' }] };
	const read = io.read;
	const write = io.write;
	let fail = false;
	io.write = (key, value) => { write(key, value); if (key === 'blocked_v3' && !value.bridge.pending) { store.set('blocked_v2', peer); fail = true; } };
	io.read = key => { if (key === 'blocked_v2' && fail) { fail = false; throw new Error('read failed'); } return read(key); };
	assert.equal(recoverV3Projection(io).status, 'pending');
	assert.equal(store.get('blocked_v3').bridge.pending, false);
	assert.equal(recoverV3Projection(io).status, 'conflict');
	assert.deepEqual(store.get('blocked_v2'), peer);
});

test('projection remains valid on restart when updatedAt exceeds the sync clock', () => {
	const { store, io } = fixture();
	const snapshot = store.get('blocked_v3');
	snapshot.updatedAt = snapshot.sync.clock + 100;
	store.set('blocked_v3', snapshot);
	assert.equal(recoverV3Projection(io).status, 'committed');
	assert.equal(recoverV3Projection(io).status, 'committed');
});
