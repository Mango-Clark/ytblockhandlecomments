import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';

function createStorage(gmStore: Record<string, unknown>) {
	const { api, gmStore: store } = loadUserscript({ gmStore });
	const settings = new api.AppSettingsStorage();
	return { api, store, settings, storage: new api.StorageV2(settings) };
}

test('migrates legacy stores only when blocked_v2 is absent', () => {
	const { storage, store } = createStorage({
		blockedHandles: ['@legacy'],
		blockedHandles_v1: { version: 1, handles: ['@v1'] }
	});

	assert.equal(Array.from(storage.all(), (item: any) => item.value).join(','), '@v1,@legacy');
	assert.equal((store.get('blocked_v2') as any)?.items.map((item: any) => item.value).join(','), '@v1,@legacy');
});

test('valid blocked_v2 never restores legacy entries on reload', () => {
	const gmStore = {
		blockedHandles: ['@legacy'],
		blockedHandles_v1: { version: 1, handles: ['@v1'] },
		blocked_v2: { version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@current' }] }
	};
	const { api, store, settings, storage } = createStorage(gmStore);

	assert.equal(Array.from(storage.all(), (item: any) => item.value).join(','), '@current');
	storage.remove({ type: 'handle', value: '@current' });
	assert.equal(new api.StorageV2(settings).all().length, 0);

	store.set('blocked_v2', { version: 2, updatedAt: 2, items: [{ type: 'handle', value: '@current' }] });
	const restored = new api.StorageV2(settings);
	restored.clear();
	assert.equal(new api.StorageV2(settings).all().length, 0);
});

function snapshot(store: Map<string, unknown>) {
	return store.get('blocked_v2');
}

test('concurrent block-list additions converge without dropping either entry', () => {
	const left = createStorage({});
	const right = createStorage({});
	left.storage.addHandle('@alpha');
	right.storage.addHandle('@beta');

	right.store.set('blocked_v2', snapshot(left.store));
	right.storage.mergeRemote();
	left.store.set('blocked_v2', snapshot(right.store));
	left.storage.mergeRemote();

	assert.equal(Array.from(left.storage.all(), (item: any) => item.value).sort().join(','), '@alpha,@beta');
	assert.equal(Array.from(right.storage.all(), (item: any) => item.value).sort().join(','), '@alpha,@beta');
});

test('concurrent add, delete, and clear operations converge deterministically', () => {
	const initial = { blocked_v2: { version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@base' }] } };
	const left = createStorage(initial);
	const right = createStorage(initial);
	left.storage.remove({ type: 'handle', value: '@base' });
	right.storage.addHandle('@new');
	right.store.set('blocked_v2', snapshot(left.store));
	right.storage.mergeRemote();
	left.store.set('blocked_v2', snapshot(right.store));
	left.storage.mergeRemote();
	assert.equal(Array.from(left.storage.all(), (item: any) => item.value).sort().join(','), Array.from(right.storage.all(), (item: any) => item.value).sort().join(','));

	const clearer = createStorage({ blocked_v2: snapshot(left.store) as any });
	const adder = createStorage({ blocked_v2: snapshot(left.store) as any });
	clearer.storage.clear();
	adder.storage.addHandle('@after-clear');
	adder.store.set('blocked_v2', snapshot(clearer.store));
	adder.storage.mergeRemote();
	clearer.store.set('blocked_v2', snapshot(adder.store));
	clearer.storage.mergeRemote();
	assert.equal(Array.from(clearer.storage.all(), (item: any) => item.value).sort().join(','), Array.from(adder.storage.all(), (item: any) => item.value).sort().join(','));
});

test('deleting a handle after changing case matching survives stale tab merges and reload', () => {
	const mixed = { type: 'handle', value: '@Mixed' };
	const keep = { type: 'handle', value: '@keep' };
	const revision = { clock: 1, writer: 'legacy' };
	const staleSnapshot = {
		version: 2, updatedAt: 1, items: [mixed, keep],
		sync: { clock: 1, entries: {
			'h:@mixed': { revision, item: mixed },
			'h:@keep': { revision, item: keep }
		} }
	};
	const left = createStorage({ blocked_v2: staleSnapshot });
	const right = createStorage({ blocked_v2: staleSnapshot });
	left.settings.setHandleCaseSensitive(true);
	assert.equal(left.storage.remove({ type: 'handle', value: '@Mixed' }), true);

	right.store.set('blocked_v2', snapshot(left.store));
	right.storage.mergeRemote(snapshot(right.store));
	left.storage.mergeRemote(staleSnapshot);

	assert.deepEqual(Array.from(left.storage.all(), (item: any) => item.value), ['@keep']);
	assert.deepEqual(Array.from(right.storage.all(), (item: any) => item.value), ['@keep']);
	const reopened = createStorage({ blocked_v2: snapshot(right.store) });
	assert.deepEqual(Array.from(reopened.storage.all(), (item: any) => item.value), ['@keep']);
});

test('case variants survive unrelated writes and are removed together by insensitive deletion', () => {
	const { storage, settings } = createStorage({});
	settings.setHandleCaseSensitive(true);
	storage.setAll([
		{ type: 'handle', value: '@Mixed' },
		{ type: 'handle', value: '@mixed' },
		{ type: 'handle', value: '@keep' }
	]);
	settings.setHandleCaseSensitive(false);
	assert.deepEqual(Array.from(storage.all(), (item: any) => item.value), ['@Mixed', '@keep']);
	storage.addHandle('@new');
	settings.setHandleCaseSensitive(true);
	assert.deepEqual(Array.from(storage.all(), (item: any) => item.value), ['@Mixed', '@mixed', '@keep', '@new']);

	settings.setHandleCaseSensitive(false);
	assert.equal(storage.remove({ type: 'handle', value: '@Mixed' }), true);
	settings.setHandleCaseSensitive(true);
	assert.deepEqual(Array.from(storage.all(), (item: any) => item.value), ['@keep', '@new']);
});

test('legacy v2 snapshots preserve handle spelling on reload and remote merge', () => {
	const legacy = {
		version: 2,
		updatedAt: 1,
		items: [{ type: 'handle', value: '@Mixed' }, { type: 'handle', value: '@mixed' }]
	};
	const reloaded = createStorage({ blocked_v2: legacy });
	const remote = createStorage({});
	remote.store.set('blocked_v2', legacy);
	assert.equal(remote.storage.mergeRemote(), true);

	for (const { store, settings, storage } of [reloaded, remote]) {
		assert.deepEqual(Array.from(storage.all(), (item: any) => item.value), ['@Mixed']);
		assert.equal(storage.addHandle('@new'), true);
		settings.setHandleCaseSensitive(true);
		assert.deepEqual(Array.from(storage.all(), (item: any) => item.value), ['@Mixed', '@mixed', '@new']);
		const reopened = createStorage({ blocked_v2: snapshot(store), app_settings_v1: { handleCaseSensitive: true } });
		assert.deepEqual(Array.from(reopened.storage.all(), (item: any) => item.value), ['@Mixed', '@mixed', '@new']);
	}
});

test('entry revision above snapshot clock cannot resurrect a deleted rule', () => {
	const stale = { version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@old' }], sync: { clock: 1, entries: { 'h:@old': { revision: { clock: 9000000000000, writer: 'old' }, item: { type: 'handle', value: '@old' } } } } };
	const { storage, store } = createStorage({ blocked_v2: stale });
	assert.equal(storage.remove({ type: 'handle', value: '@old' }), true);
	storage.mergeRemote(stale);
	assert.deepEqual(Array.from(storage.all()), []);
	assert.equal((store.get('blocked_v2') as any).items.length, 0);
});

test('v1 migration preserves case variants for later exact matching', () => {
	const { api, store, settings, storage } = createStorage({ blockedHandles_v1: { version: 1, handles: ['@Mixed', '@mixed'] } });
	assert.equal(storage.all().length, 1);
	assert.equal(storage.addHandle('@new'), true);
	settings.setHandleCaseSensitive(true);
	assert.deepEqual(Array.from(storage.all(), (item: any) => item.value).sort(), ['@Mixed', '@mixed', '@new']);
	const reloaded = new api.StorageV2(settings);
	assert.deepEqual(Array.from(reloaded.all(), (item: any) => item.value).sort(), ['@Mixed', '@mixed', '@new']);
	assert.ok(store.has('blocked_v2'));
});

test('high clear revision advances the clock before adding a new rule', () => {
	const source = { version: 2, updatedAt: 1, items: [], sync: { clock: 1, clear: { clock: 9000000000000, writer: 'old' }, entries: {} } };
	const { api, storage, settings } = createStorage({ blocked_v2: source });
	assert.equal(storage.addHandle('@new'), true);
	assert.equal(new api.StorageV2(settings).all()[0].value, '@new');
});
