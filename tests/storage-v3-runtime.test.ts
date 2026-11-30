import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';

test('runtime migrates v1 to durable v3 and prefers it on reload', () => {
	const v1 = { version: 1, handles: ['@legacy'] };
	const { api, gmStore } = loadUserscript({ gmStore: { blockedHandles_v1: v1 } });
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	assert.equal((gmStore.get('blocked_v3') as any).version, 3);
	assert.equal((gmStore.get('blocked_v3') as any).bridge.pending, false);
	assert.equal(storage.remove({ type: 'handle', value: '@legacy' }), true);
	gmStore.delete('blocked_v2');
	assert.deepEqual(Array.from(new api.StorageV2(settings).all()), []);
	assert.deepEqual(gmStore.get('blockedHandles_v1'), v1);
});

test('runtime keeps a committed rule when v2 projection fails and retries on restart', () => {
	const { api, context, gmStore } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const write = context.GM_setValue;
	context.GM_setValue = (key: string, value: unknown) => {
		if (key === 'blocked_v2') throw new Error('projection unavailable');
		write(key, value);
	};
	const result = storage.setAllResult([{ type: 'handle', value: '@committed' }]);
	assert.equal(result.ok, false);
	assert.equal(result.value[0].value, '@committed');
	assert.equal((gmStore.get('blocked_v3') as any).bridge.pending, true);
	context.GM_setValue = write;
	assert.equal(new api.StorageV2(settings).all()[0].value, '@committed');
	assert.equal((gmStore.get('blocked_v3') as any).bridge.pending, false);
	assert.equal((gmStore.get('blocked_v2') as any).items[0].value, '@committed');
});

test('a stale tab cannot overwrite v3 with a replacement built from its old rules', () => {
	const { api, gmStore } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const first = new api.StorageV2(settings);
	const second = new api.StorageV2(settings);
	const stale = new api.StorageV2(settings);
	assert.equal(first.addHandle('@first'), true);
	assert.equal(stale.addHandle('@missed'), false);
	assert.equal(stale.all()[0].value, '@first');
	assert.equal(second.setAllResult([{ type: 'handle', value: '@second' }]).ok, false);
	assert.deepEqual(Array.from((gmStore.get('blocked_v3') as any).items, (item: any) => item.value), ['@first']);
	assert.equal(second.addHandle('@second'), true);
	first.mergeRemote();
	assert.deepEqual(Array.from(first.all(), (item: any) => item.value), ['@first', '@second']);
});

test('adding a handle reports the durable v3 save while projection is pending', () => {
	const { api, context, document, gmStore } = loadUserscript();
	const app = new api.App();
	const write = context.GM_setValue;
	context.GM_setValue = (key: string, value: unknown) => {
		if (key === 'blocked_v2') throw new Error('projection unavailable');
		write(key, value);
	};
	assert.equal(app.addHandleRule('@committed'), true);
	assert.equal((gmStore.get('blocked_v3') as any).items[0].value, '@committed');
	assert.equal(document.querySelector('.tm-toast')?.textContent, api.t('storageSyncIncomplete'));
});

test('adding a handle reports failure if the durable head changes during projection', () => {
	const { api, context, gmStore } = loadUserscript();
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	const prior = gmStore.get('blocked_v3');
	const write = context.GM_setValue;
	context.GM_setValue = (key: string, value: unknown) => {
		if (key === 'blocked_v2') gmStore.set('blocked_v3', prior);
		else write(key, value);
	};
	assert.equal(storage.addHandle('@overridden'), false);
	assert.equal((gmStore.get('blocked_v3') as any).items.length, 0);
});

test('pair acknowledgement failure retains the journal and retries without rewriting pairs', () => {
	const { api, context, gmStore } = loadUserscript();
	const app = new api.App();
	const ucid = 'UC1234567890';
	app.storage.addHandle('@alpha');
	app.pairStore.upsertPair({ handle: '@alpha', ucid, status: 'verified', verifiedAt: Date.now() });
	const write = context.GM_setValue;
	let pairWrites = 0;
	context.GM_setValue = (key: string, value: any) => {
		if (key === 'blocked_v3' && !value.bridge.pending) throw new Error('acknowledgement unavailable');
		if (key === 'pair_meta_v1') pairWrites += 1;
		write(key, value);
	};
	assert.equal(app.removeHandleRule('@alpha'), false);
	assert.equal(pairWrites, 1);
	assert.ok((gmStore.get('blocked_v3') as any).bridge.operation);
	context.GM_setValue = (key: string, value: unknown) => {
		if (key === 'pair_meta_v1') pairWrites += 1;
		write(key, value);
	};
	assert.equal(app.storage.refreshFromStorage(), true);
	assert.equal(pairWrites, 1);
	assert.equal((gmStore.get('blocked_v3') as any).bridge.operation, null);
});

test('invalid pair revisions and unknown scalar fields prevent paired deletion', () => {
	for (const defect of ['revision', 'scalar']) {
		const { api, gmStore } = loadUserscript();
		const app = new api.App();
		app.storage.addHandle('@alpha');
		app.pairStore.upsertPair({ handle: '@alpha', ucid: 'UC1234567890', status: 'verified', verifiedAt: Date.now() });
		const source: any = structuredClone(gmStore.get('pair_meta_v1'));
		const revision = Object.values<any>(source.sync.pairs)[0].revision;
		if (defect === 'revision') revision.clock = 'invalid';
		else source.sync.scalars.futureField = { revision, value: true };
		gmStore.set('pair_meta_v1', source);
		assert.equal(app.removeHandleRule('@alpha'), false);
		assert.equal(app.storage.all()[0].value, '@alpha');
		assert.deepEqual(gmStore.get('pair_meta_v1'), source);
		assert.equal((gmStore.get('blocked_v3') as any).bridge.operation, null);
	}
});

test('repeated remote notifications of acknowledged v3 data do not write storage', () => {
	const { api, context, dispatchGMValueChange, gmStore } = loadUserscript();
	const app = new api.App();
	app.storage.addHandle('@alpha');
	const write = context.GM_setValue;
	const writes: string[] = [];
	context.GM_setValue = (key: string, value: unknown) => {
		writes.push(key);
		write(key, value);
	};
	for (const key of ['blocked_v2', 'blocked_v3', 'blocked_v2', 'blocked_v3']) {
		dispatchGMValueChange(key, gmStore.get(key));
	}
	assert.deepEqual(writes, []);
});

test('pair changes during acknowledgement are preserved with the journal on restart', () => {
	const { api, context, gmStore } = loadUserscript();
	const app = new api.App();
	const ucid = 'UC1234567890';
	app.storage.addHandle('@alpha');
	app.pairStore.upsertPair({ handle: '@alpha', ucid, status: 'verified', verifiedAt: Date.now() });
	const previous = structuredClone(gmStore.get('pair_meta_v1'));
	const write = context.GM_setValue;
	context.GM_setValue = (key: string, value: any) => {
		write(key, value);
		if (key === 'blocked_v3' && value.bridge.operation?.phase === 'pairs-applied') gmStore.set('pair_meta_v1', previous);
	};
	assert.equal(app.removeHandleRule('@alpha'), false);
	assert.equal(app.storage.getSynchronizationStatus(), 'conflict');
	assert.deepEqual(gmStore.get('pair_meta_v1'), previous);
	const { api: reopened, gmStore: reopenedStore } = loadUserscript({ gmStore: Object.fromEntries(gmStore) });
	const reloaded = new reopened.App();
	assert.equal(reloaded.storage.getSynchronizationStatus(), 'conflict');
	assert.equal((reopenedStore.get('blocked_v3') as any).bridge.operation.phase, 'pairs-applied');
	assert.deepEqual(reopenedStore.get('pair_meta_v1'), previous);
});
