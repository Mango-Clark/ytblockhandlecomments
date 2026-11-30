import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';

function loadWithWriteFailure() {
	return loadUserscript({
		gmStore: { blocked_v2: { version: 2, updatedAt: 1, items: [] } },
		gmSetValue: () => { throw new Error('quota exceeded'); }
	});
}

test('preserves settings when Tampermonkey rejects a write', () => {
	const { api } = loadWithWriteFailure();
	const settings = new api.AppSettingsStorage();
	settings.setDislikeMode('always');
	assert.equal(settings.getDislikeMode(), 'none');
	assert.ok(settings.getLastSaveError());
});

test('preserves the block list when Tampermonkey rejects a write', () => {
	const { api } = loadWithWriteFailure();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	assert.equal(storage.addHandle('@blocked'), false);
	assert.equal(storage.all().length, 0);
	assert.ok(storage.getLastSaveError());
});

test('continues first block-list migration when Tampermonkey rejects a write', () => {
	const { api } = loadUserscript({
		gmStore: { blockedHandles: ['@legacy'] },
		gmSetValue: () => { throw new Error('quota exceeded'); }
	});
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	assert.deepEqual(Array.from(storage.all()), []);
	assert.ok(storage.getLastSaveError());
});

test('retries first block-list migration after a transient write failure', () => {
	let failed = true;
	const { api, gmStore } = loadUserscript({
		gmStore: { blockedHandles: ['@legacy'] },
		gmSetValue: (key, value) => {
			if (failed) { failed = false; throw new Error('quota exceeded'); }
			gmStore.set(key, value);
		}
	});
	const settings = new api.AppSettingsStorage();
	const failedMigration = new api.StorageV2(settings);
	assert.deepEqual(Array.from(failedMigration.all()), []);
	const retriedMigration = new api.StorageV2(settings);
	assert.deepEqual(Array.from(retriedMigration.all(), (item: any) => item.value), ['@legacy']);
	assert.equal((gmStore.get('blocked_v2') as any)?.items[0]?.value, '@legacy');
});

test('preserves pair metadata when Tampermonkey rejects a write', () => {
	const { api } = loadWithWriteFailure();
	const store = new api.PairMetaStorage(new api.AppSettingsStorage());
	const result = store.upsertPair({ handle: '@alpha', ucid: 'UC1234567890', status: 'verified', verifiedAt: Date.now(), source: 'test' });
	assert.equal(result.ok, false);
	assert.equal(store.getPair('@alpha'), null);
	store.setUcidDetectionEnabled(true);
	assert.equal(store.isUcidDetectionEnabled(), false);
	assert.ok(store.getLastSaveError());
});

test('distinguishes missing values from failed reads and blocks writes over a failed baseline', () => {
	let failReads = true;
	let writes = 0;
	const { api, gmStore } = loadUserscript({
		gmGetValue: (key, fallback) => {
			if (failReads && key === 'app_settings_v1') throw new Error('storage unavailable');
			return gmStore.has(key) ? gmStore.get(key) : fallback;
		},
		gmSetValue: (key, value) => { writes += 1; gmStore.set(key, value); }
	});
	const failed = new api.AppSettingsStorage();
	assert.equal(failed.getReadStatus().ok, false);
	assert.deepEqual(Array.from(failed.getReadStatus().failed), ['app_settings_v1']);
	assert.equal(failed.getLastReadError().keys[0], 'app_settings_v1');
	failed.setDislikeMode('always');
	assert.equal(writes, 0);
	assert.equal(gmStore.has('app_settings_v1'), false);

	failReads = false;
	const recovered = new api.AppSettingsStorage();
	assert.equal(recovered.getReadStatus().ok, true);
	recovered.setDislikeMode('always');
	assert.equal(writes, 1);
	assert.equal(recovered.getDislikeMode(), 'always');
});

test('does not run block-list migration or remote merge after a failed read', () => {
	let failReads = true;
	let writes = 0;
	const { api, gmStore } = loadUserscript({
		gmGetValue: (key, fallback) => {
			if (failReads && key === 'blocked_v2') throw new Error('storage unavailable');
			return gmStore.has(key) ? gmStore.get(key) : fallback;
		},
		gmSetValue: (key, value) => { writes += 1; gmStore.set(key, value); }
	});
	gmStore.set('blockedHandles', ['@legacy']);
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	assert.equal(storage.all().length, 0);
	assert.equal(storage.getReadStatus().ok, false);
	assert.equal(writes, 0);
	assert.equal(storage.mergeRemote({ version: 2, items: [{ type: 'handle', value: '@remote' }] }), false);

	failReads = false;
	const recovered = new api.StorageV2(new api.AppSettingsStorage());
	assert.equal(recovered.all()[0]?.value, '@legacy');
});

test('does not apply remote settings or API values after failed reads', () => {
	for (const key of ['app_settings_v1', 'youtube_data_api_v3_config']) {
		const { api, dispatchGMValueChange } = loadUserscript({
			gmGetValue: (readKey, fallback) => {
				if (readKey === key) throw new Error('storage unavailable');
				return fallback;
			}
		});
		const app = new api.App();
		let applied = 0;
		const store = key === 'app_settings_v1' ? app.settings : app.apiConfig;
		store.setAllLocal = () => { applied += 1; };
		dispatchGMValueChange(key, key === 'app_settings_v1' ? {} : { version: 2 }, 0);
		assert.equal(applied, 0);
	}
});

test('does not report a block-list sync success when remote merge is rejected', () => {
	const { api, dispatchGMValueChange } = loadUserscript({ gmStore: { blocked_v2: { version: 2, items: [] } } });
	const app = new api.App();
	let refreshed = 0;
	app.refreshAfterStorageChange = () => { refreshed += 1; };
	app.storage.mergeRemote = () => false;
	dispatchGMValueChange('blocked_v2', { version: 2, items: [{ type: 'handle', value: '@remote' }] }, 0);
	assert.equal(refreshed, 0);
});

test('reports failed API-test result persistence explicitly', async () => {
	const { api } = loadWithWriteFailure();
	const app = new api.App();
	const result = {
		checkedAt: Date.now(), ok: true, category: 'ok', httpStatus: 200, message: 'OK'
	};
	app.pairService.testApiKey = async () => result;
	const operation = await app.testApiKey();
	assert.equal(operation.ok, false);
	assert.equal(operation.result, result);
	assert.equal(app.apiConfig.getLastTestResult(), null);
});

test('API test results and quota counters stay with the key in use when the test began', async () => {
	const configKey = 'youtube_data_api_v3_config';
	const quota = { checkedAt: 100, ok: false, category: 'quota', httpStatus: 403, message: 'Quota' };
	for (const change of ['replace', 'clear', 'replace-and-restore', 'remote-notification', 'remote-before-notification']) {
		const { api, gmStore, dispatchGMValueChange } = loadUserscript({
			gmStore: { [configKey]: { apiKey: 'old-key', quotaFailureCount: 1 } }
		});
		const app = new api.App();
		let finish: () => void = () => {};
		app.pairService.testApiKey = () => new Promise(resolve => {
			finish = () => resolve(quota);
		});
		const operation = app.testApiKey();
		let expectedKey = 'new-key';

		if (change === 'remote-notification' || change === 'remote-before-notification') {
			const remoteState = { version: 2, apiKey: expectedKey, quotaFailureCount: 0 };
			gmStore.set(configKey, remoteState);
			if (change === 'remote-notification') dispatchGMValueChange(configKey, remoteState);
		} else if (change === 'clear') {
			app.apiConfig.clearApiKey();
			expectedKey = '';
		} else {
			app.apiConfig.setApiKey(expectedKey);
			if (change === 'replace-and-restore') {
				expectedKey = 'old-key';
				app.apiConfig.setApiKey(expectedKey);
			}
		}
		finish();
		assert.equal((await operation).discarded, true, change);
		assert.equal(app.apiConfig.getApiKey(), expectedKey, change);
		assert.equal(app.apiConfig.getLastTestResult(), null, change);
		assert.equal(app.apiConfig.getState().quotaFailureCount, 0, change);
		assert.equal((gmStore.get(configKey) as { apiKey: string }).apiKey, expectedKey, change);
	}

	const { api } = loadUserscript({ gmStore: { [configKey]: { apiKey: 'test-key', quotaFailureCount: 1 } } });
	const app = new api.App();
	app.pairService.testApiKey = async () => quota;
	assert.equal((await app.testApiKey()).ok, true);
	assert.equal(app.apiConfig.getLastTestResult().category, 'quota');
	assert.equal(app.apiConfig.getQuotaGuidance().count, 2);
});

test('preserves API keys when Tampermonkey rejects a write', () => {
	const { api } = loadWithWriteFailure();
	const config = new api.ApiConfigStorage();
	config.setApiKey('secret-key');
	assert.equal(config.getApiKey(), '');
	assert.ok(config.getLastSaveError());
});

test('does not clear logs when Tampermonkey rejects a write', () => {
	const { api } = loadWithWriteFailure();
	const logger = new api.Logger({ getLogging: () => ({ fileEnabled: true, consoleEnabled: false, level: 'debug', retention: 10 }) });
	assert.equal(logger.clear(), false);
	logger.info('write fails');
	assert.equal(logger.getEntries().length, 0);
	assert.ok(logger.getLastSaveError());
});

test('reports failed imports without changing the block list', async () => {
	for (const input of ['@blocked', JSON.stringify({ handles: ['@blocked'] })]) {
		const { api, document } = loadWithWriteFailure();
		const storage = new api.StorageV2(new api.AppSettingsStorage());
		const manager = new api.BlockListManager({ storage, refreshAfterStorageChange: () => {} });
		manager.importList();
		document.querySelector('textarea').value = input;
		document.querySelectorAll('button').find((button: any) => button.textContent === api.t('importBtn')).click();
		await Promise.resolve();
		assert.equal(storage.all().length, 0);
	}
});

test('removing a paired handle writes its two rules together and preserves shared UIDs', () => {
	const { api, context } = loadUserscript();
	const app = new api.App();
	const uid = 'UC1234567890';
	for (const handle of ['@alpha', '@other']) {
		app.storage.addHandle(handle);
		app.pairStore.upsertPair({ handle, ucid: uid, status: 'verified', verifiedAt: Date.now() });
	}
	app.storage.addId(uid);
	const write = context.GM_setValue;
	let blockWrites = 0;
	context.GM_setValue = (key: string, value: any) => {
		if (key === 'blocked_v2') blockWrites += 1;
		write(key, value);
	};

	assert.equal(app.removeHandleRule('@alpha'), true);
	assert.equal(app.storage.all().some((item: any) => item.type === 'id'), true);
	assert.equal(app.removeHandleRule('@other'), true);
	assert.equal(app.storage.all().length, 0);
	assert.equal(app.pairStore.allPairs().length, 0);
	assert.equal(blockWrites, 2);
});

test('insensitive deletion removes all case-variant UIDs while retaining shared active UIDs', () => {
	const { api, gmStore } = loadUserscript();
	const app = new api.App();
	const removedUid = 'UC1111111111';
	const sharedUid = 'UC2222222222';
	const otherUid = 'UC3333333333';
	const addPair = (handle: string, uid: string) => app.pairStore.upsertPair({ handle, ucid: uid, status: 'verified', verifiedAt: Date.now() });
	app.settings.setHandleCaseSensitive(true);
	addPair('@cleared', removedUid);
	app.pairStore.clearPairs();
	addPair('@deleted', removedUid);
	app.pairStore.removePair('@deleted');
	for (const [handle, uid] of [['@Mixed', sharedUid], ['@mixed', removedUid], ['@Other', sharedUid], ['@other', otherUid]]) {
		app.storage.addHandle(handle);
		app.storage.addId(uid);
		addPair(handle, uid);
	}
	app.settings.setHandleCaseSensitive(false);
	const { api: reopened } = loadUserscript({ gmStore: Object.fromEntries(gmStore) });
	const reloaded = new reopened.App();
	assert.equal(reloaded.pairStore.allPairs().length, 2);

	assert.equal(reloaded.removeHandleRule('@Mixed'), true);
	assert.deepEqual(Array.from(reloaded.storage.all().filter((item: any) => item.type === 'id'), (item: any) => item.value).sort(), [sharedUid, otherUid]);
	assert.equal(reloaded.pairStore.allStoredPairs().length, 2);
});

test('exact deletion preserves a different active spelling stored under a legacy pair key', () => {
	const { api, gmStore } = loadUserscript();
	const app = new api.App();
	const uid = 'UC1234567890';
	app.storage.addHandle('@Mixed');
	app.storage.addId(uid);
	app.pairStore.upsertPair({ handle: '@Mixed', ucid: uid, status: 'verified', verifiedAt: Date.now() });
	const { api: peerApi } = loadUserscript({ gmStore: Object.fromEntries(gmStore) });
	const peer = new peerApi.App();

	app.settings.setHandleCaseSensitive(true);
	app.storage.addHandle('@mixed');
	assert.equal(app.removeHandleRule('@mixed'), true);
	assert.deepEqual(Array.from(app.storage.all(), (item: any) => item.value), ['@Mixed', uid]);

	peer.pairStore.mergeRemote(gmStore.get('pair_meta_v1'));
	assert.equal(peer.pairStore.getPair('@Mixed')?.ucid, uid);
	const { api: reopened } = loadUserscript({ gmStore: Object.fromEntries(gmStore) });
	const reloaded = new reopened.App();
	assert.equal(reloaded.pairStore.getPair('@Mixed')?.ucid, uid);

	assert.equal(reloaded.removeHandleRule('@Mixed'), true);
	assert.equal(reloaded.storage.all().length, 0);
	assert.equal(reloaded.pairStore.getPair('@Mixed'), null);
});

test('pair metadata is unchanged when the block-list deletion is rejected', () => {
	const { api, context } = loadUserscript();
	const app = new api.App();
	const uid = 'UC1234567890';
	app.storage.addHandle('@alpha');
	app.storage.addId(uid);
	app.pairStore.upsertPair({ handle: '@alpha', ucid: uid, status: 'verified', verifiedAt: Date.now() });
	const write = context.GM_setValue;
	let pairWrites = 0;
	context.GM_setValue = (key: string, value: any) => {
		if (key === 'blocked_v3') throw new Error('quota exceeded');
		if (key === 'pair_meta_v1') pairWrites += 1;
		write(key, value);
	};

	assert.equal(app.removeHandleRule('@alpha'), false);
	assert.equal(app.storage.all().length, 2);
	assert.equal(app.pairStore.getPair('@alpha')?.ucid, uid);
	assert.equal(pairWrites, 0);
});

test('single, bulk, and full deletion recover the pair journal after a write failure', () => {
	for (const operation of ['remove', 'bulk', 'clear']) {
		const { api, context, gmStore } = loadUserscript();
		const app = new api.App();
		const uid = 'UC1234567890';
		app.settings.setHandleCaseSensitive(true);
		app.storage.addHandle('@Alpha');
		app.storage.addHandle('@alpha');
		app.storage.addId(uid);
		app.pairStore.upsertPair({ handle: '@Alpha', ucid: uid, status: 'verified', verifiedAt: Date.now() });
		app.settings.setHandleCaseSensitive(false);
		const write = context.GM_setValue;
		context.GM_setValue = (key: string, value: any) => {
			if (key === 'pair_meta_v1') throw new Error('quota exceeded');
			write(key, value);
		};
		const remove = () => operation === 'clear' ? app.clearAllEntries()
			: operation === 'bulk' ? app.removeEntries(app.storage.all()) : app.removeHandleRule('@Alpha');

		assert.equal(remove(), false, operation);
		assert.equal(app.storage.allStoredRules().length, 0, operation);
		assert.equal(app.pairStore.allPairs().length, 1, operation);
		assert.ok((gmStore.get('blocked_v3') as any).bridge.operation, operation);
		const { api: reopened, gmStore: reloadedStore } = loadUserscript({ gmStore: Object.fromEntries(gmStore) });
		const reloaded = new reopened.App();
		assert.equal(reloaded.storage.allStoredRules().length, 0, operation);
		assert.equal(reloaded.pairStore.allPairs().length, 0, operation);
		assert.equal((reloadedStore.get('blocked_v3') as any).bridge.operation, null, operation);
	}
});

test('pending paired deletion blocks unrelated rule writes in another tab', () => {
	const shared = new Map<string, unknown>();
	const access = {
		gmGetValue: (key: string, fallback: unknown) => shared.has(key) ? structuredClone(shared.get(key)) : fallback,
		gmSetValue: (key: string, value: unknown) => shared.set(key, structuredClone(value))
	};
	const { api, context } = loadUserscript(access);
	const app = new api.App();
	const ucid = 'UC1234567890';
	app.storage.addHandle('@alpha');
	app.storage.addHandle('@keep');
	app.storage.addId(ucid);
	app.pairStore.upsertPair({ handle: '@alpha', ucid, status: 'verified', verifiedAt: Date.now() });
	const { api: peerApi } = loadUserscript(access);
	const peer = new peerApi.StorageV2(new peerApi.AppSettingsStorage());
	context.GM_setValue = (key: string, value: unknown) => {
		if (key !== 'pair_meta_v1') return access.gmSetValue(key, value);
		assert.equal(peer.addHandle('@peer'), false);
		assert.equal(peer.clear(), false);
		throw new Error('pair metadata rejected');
	};
	assert.equal(app.removeHandleRule('@alpha'), false);
	assert.deepEqual(Array.from(app.storage.all(), (item: any) => item.value), ['@keep']);
	assert.equal(peer.hasPendingProjection(), true);
	context.GM_setValue = access.gmSetValue;
	assert.equal(app.storage.refreshFromStorage(), true);
	assert.equal(peer.refreshFromStorage(), true);
	assert.equal(peer.addHandle('@peer'), true);
});

test('pair updates report metadata persistence failures without success counts', async () => {
	const { api } = loadUserscript({ gmStore: { blocked_v2: { version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@alpha' }] } }, gmSetValue: () => { throw new Error('quota exceeded'); } });
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	service.resolveHandleToUcid = async () => ({ ucid: 'UC1234567890', source: 'test' });

	const stats = await service.createPairsForHandles(['@alpha']);
	assert.equal(stats.created, 0);
	assert.ok(stats.failed >= 1);
	assert.ok((stats.persistenceFailures || 0) >= 1);
	assert.equal(pairStore.getPair('@alpha'), null);
});

test('pair updates report failed check timestamp persistence', async () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	storage.addHandle('@alpha');
	service.resolveHandleToUcid = async () => ({ ucid: 'UC1234567890', source: 'test' });
	pairStore.setLastPairCheckAt = () => ({ ok: false, value: pairStore.getState(), error: new Error('quota exceeded') });

	const stats = await service.createPairsForHandles(['@alpha']);
	assert.equal(stats.created, 1);
	assert.equal(stats.failed, 1);
	assert.equal(stats.persistenceFailures, 1);
	assert.equal(pairStore.getPair('@alpha')?.ucid, 'UC1234567890');
});

test('pair updates leave metadata unchanged when the v3 commit fails', async () => {
	const { api, context } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	storage.addHandle('@alpha');
	service.resolveHandleToUcid = async () => ({ ucid: 'UC1234567890', source: 'test' });
	const write = context.GM_setValue;
	context.GM_setValue = (key: string, value: unknown) => {
		if (key === 'blocked_v3') throw new Error('quota exceeded');
		write(key, value);
	};

	const stats = await service.createPairsForHandles(['@alpha']);
	assert.equal(stats.created, 0);
	assert.equal(stats.failed, 1);
	assert.equal(stats.persistenceFailures, 1);
	assert.equal(pairStore.getPair('@alpha'), null);
});


test('pair updates can retry after a transient metadata write failure', async () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	storage.addHandle('@alpha');
	service.resolveHandleToUcid = async () => ({ ucid: 'UC1234567890', source: 'test' });
	let failed = true;
	const replacePairs = pairStore.replacePairs.bind(pairStore);
	pairStore.replacePairs = (handles: string[], pairs: any[]) => {
		if (failed) { failed = false; return { ok: false, value: pairStore.getState(), error: new Error('quota exceeded') }; }
		return replacePairs(handles, pairs);
	};

	const first = await service.createPairsForHandles(['@alpha']);
	const second = await service.createPairsForHandles(['@alpha']);
	assert.equal(first.created, 0);
	assert.equal(second.created, 1);
	assert.equal(pairStore.getPair('@alpha')?.ucid, 'UC1234567890');
});

test('imports can retry after a failed persistence attempt', async () => {
	const { api, document } = loadUserscript();
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	const manager = new api.BlockListManager({ storage, refreshAfterStorageChange: () => {} });
	const setAllResult = storage.setAllPreservingVariantsResult.bind(storage);
	let failed = true;
	storage.setAllPreservingVariantsResult = (items: any[]) => {
		if (failed) { failed = false; return { ok: false, value: storage.all(), error: new Error('quota exceeded') }; }
		return setAllResult(items);
	};
	manager.importList();
	document.querySelector('textarea').value = JSON.stringify({ handles: ['@retry'] });
	document.querySelectorAll('button').find((button: any) => button.textContent === api.t('importBtn')).click();
	await Promise.resolve();
	assert.equal(storage.all().length, 0);

	manager.importList();
	document.querySelector('textarea').value = JSON.stringify({ handles: ['@retry'] });
	document.querySelectorAll('button').find((button: any) => button.textContent === api.t('importBtn')).click();
	await Promise.resolve();
	assert.equal(storage.all()[0].value, '@retry');
});

test('imports use the legacy setAll contract when result helpers are unavailable', async () => {
	const { api, document } = loadUserscript();
	const items: any[] = [];
	let writes = 0;
	const storage = {
		all: () => items.slice(),
		setAll: (next: any[]) => { writes += 1; items.splice(0, items.length, ...next); return items.slice(); },
		getLastSaveError: () => null
	};
	const manager = new api.BlockListManager({ storage, refreshAfterStorageChange: () => {} });
	manager.importList();
	document.querySelector('textarea').value = '@legacy';
	document.querySelectorAll('button').find((button: any) => button.textContent === api.t('importBtn')).click();
	await Promise.resolve();
	assert.equal(writes, 1);
	assert.equal(items[0].value, '@legacy');
});

test('pair operation logs persistence failure counts', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	let logged: any = null;
	app.logger.warn = (_message: string, details: any) => { logged = details; };
	app.pairService.createMissingPairs = async () => ({ created: 0, refreshed: 0, mismatches: 0, failed: 1, addedIds: 0, skipped: 0, items: [], persistenceFailures: 2 });
	await app.runPairUpdate('create');
	assert.equal(logged.persistenceFailures, 2);
});

test('imports only complete valid settings and preserves state on write failure', () => {
	const { api } = loadWithWriteFailure();
	const settings = new api.AppSettingsStorage();
	const original = settings.getState();
	assert.equal(settings.importSettings({ ...original, dislikeMode: 'invalid' }), 'invalid');
	assert.equal(settings.importSettings({ version: 2 }), 'invalid');
	assert.equal(settings.importSettings(original), 'failed');
	assert.equal(settings.importSettings({ ...original, dislikeMode: 'always' }), 'failed');
	assert.equal(settings.getDislikeMode(), 'none');
});

test('imports settings and persists them for a new instance', () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	assert.equal(settings.importSettings({ ...settings.getState(), dislikeMode: 'always' }), 'ok');
	assert.equal(new api.AppSettingsStorage().getDislikeMode(), 'always');
	assert.equal(settings.importSettings(settings.getState()), 'ok');
});

test('unknown block-list storage is preserved and prevents legacy migration and edits', () => {
	const invalid = { version: 9, items: [{ type: 'handle', value: '@future' }] };
	const { api, gmStore } = loadUserscript({ gmStore: { blocked_v2: invalid, blockedHandles: ['@legacy'] } });
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	assert.equal(storage.getReadStatus().ok, false);
	assert.equal(storage.addHandle('@new'), false);
	assert.deepEqual(gmStore.get('blocked_v2'), invalid);
	assert.equal(storage.refreshFromStorage(() => false), false);
	assert.equal(storage.getReadStatus().ok, false);
	assert.equal(storage.addHandle('@new'), false);
	assert.deepEqual(gmStore.get('blocked_v2'), invalid);
	assert.equal(storage.mergeRemote({ version: 2, items: [{ type: 'handle', value: '@remote' }] }), false);
});

test('invalid v1 or v2 data rejects empty writes without clearing pairs', () => {
	for (const gmStore of [
		{ blocked_v2: { version: 9, items: [] } },
		{ blockedHandles_v1: { version: 9, handles: [] } }
	]) {
		const { api } = loadUserscript({ gmStore });
		const app = new api.App();
		app.pairStore.upsertPair({ handle: '@kept', ucid: 'UC12345678901234567890' });
		assert.equal(app.storage.setAllResult([]).ok, false);
		assert.equal(app.storage.setAllPreservingVariantsResult([]).ok, false);
		assert.equal(app.storage.clear(), false);
		assert.equal(app.clearAllEntries(), false);
		assert.ok(app.pairStore.getPair('@kept'));
	}
});

test('a newer incompatible snapshot arriving after startup cannot be overwritten', () => {
	const { api, gmStore } = loadUserscript();
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	const future = { version: 9, items: [{ type: 'handle', value: '@future' }] };
	gmStore.set('blocked_v2', future);
	assert.equal(storage.setAllResult([]).ok, false);
	assert.equal(storage.addHandle('@new'), false);
	assert.deepEqual(gmStore.get('blocked_v2'), future);
});

test('a delayed remote snapshot cannot overwrite a newer incompatible snapshot', () => {
	const { api, gmStore } = loadUserscript();
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	storage.addHandle('@old');
	const future = { version: 9, items: [{ type: 'handle', value: '@future' }] };
	gmStore.set('blocked_v2', future);
	assert.equal(storage.mergeRemote({ version: 2, items: [] }), false);
	assert.equal(storage.getReadStatus().ok, false);
	assert.deepEqual(gmStore.get('blocked_v2'), future);
});

test('a stale remote snapshot cannot be applied after a newer incompatible snapshot arrives', () => {
	const { api, gmStore } = loadUserscript();
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	const future = { version: 9, items: [{ type: 'handle', value: '@future' }] };
	gmStore.set('blocked_v2', future);
	assert.equal(storage.mergeRemote({ version: 2, items: [{ type: 'handle', value: '@stale' }] }), false);
	assert.equal(storage.getReadStatus().ok, false);
	assert.deepEqual(Array.from(storage.all()), []);
	assert.deepEqual(gmStore.get('blocked_v2'), future);
});

test('a newer incompatible remote event is reported and blocks writes immediately', () => {
	const { api, gmStore, dispatchGMValueChange } = loadUserscript();
	const app = new api.App();
	const future = { version: 9, items: [] };
	gmStore.set('blocked_v2', future);
	dispatchGMValueChange('blocked_v2', future);
	assert.equal(app.storage.getReadStatus().ok, false);
	assert.equal(app.storage.addHandle('@new'), false);
	assert.deepEqual(gmStore.get('blocked_v2'), future);
});

test('a stale incompatible event refreshes current valid rules and the UI', () => {
	const { api, gmStore, dispatchGMValueChange } = loadUserscript();
	const app = new api.App();
	let refreshes = 0;
	app.refreshAfterStorageChange = () => { refreshes += 1; };
	gmStore.set('blocked_v2', { version: 2, updatedAt: 1, items: [{ type: 'handle', value: '@latest' }] });
	dispatchGMValueChange('blocked_v2', { version: 9, items: [] });
	assert.equal(app.storage.all()[0].value, '@latest');
	assert.equal(refreshes, 1);
});

test('a stale valid event detects a newer incompatible snapshot', () => {
	const { api, gmStore, dispatchGMValueChange } = loadUserscript();
	const app = new api.App();
	const future = { version: 9, items: [] };
	gmStore.set('blocked_v2', future);
	dispatchGMValueChange('blocked_v2', { version: 2, items: [{ type: 'handle', value: '@stale' }] });
	assert.equal(app.storage.getReadStatus().ok, false);
	assert.equal(app.storage.all().length, 0);
	assert.deepEqual(gmStore.get('blocked_v2'), future);
});

test('v2 snapshots with an invalid rule or sync record are never overwritten', () => {
	for (const invalid of [
		{ version: 2, items: [{ type: 'handle', value: '@valid' }, { type: 'id', value: 'bad' }] },
		{ version: 2, items: [], sync: { entries: { 'h:@x': { revision: { clock: 'bad', writer: 'w' }, deleted: true } } } }
	]) {
		const { api, gmStore } = loadUserscript({ gmStore: { blocked_v2: invalid } });
		const storage = new api.StorageV2(new api.AppSettingsStorage());
		assert.equal(storage.getReadStatus().ok, false);
		assert.equal(storage.addHandle('@new'), false);
		assert.deepEqual(gmStore.get('blocked_v2'), invalid);
	}
});

test('v2 sync rejects mismatched keys and unsafe clocks without writing', () => {
	for (const sync of [
		{ entries: { 'h:@innocent': { revision: { clock: 1, writer: 'w' }, deleted: true, item: { type: 'handle', value: '@victim' } } } },
		{ entries: { invalid: { revision: { clock: 1, writer: 'w' }, deleted: true } } },
		{ clock: Number.MAX_SAFE_INTEGER, entries: {} },
		{ clear: { clock: Number.MAX_SAFE_INTEGER, writer: 'w' }, entries: {} }
	]) {
		const raw = { version: 2, items: [], sync };
		const { api, gmStore } = loadUserscript({ gmStore: { blocked_v2: raw } });
		const storage = new api.StorageV2(new api.AppSettingsStorage());
		assert.equal(storage.getReadStatus().ok, false);
		assert.equal(storage.addHandle('@new'), false);
		assert.deepEqual(gmStore.get('blocked_v2'), raw);
	}
});

test('invalid v2 remote rule triggers read protection, while stale invalid events refresh valid state', () => {
	for (const actualInvalid of [true, false]) {
		const { api, gmStore, dispatchGMValueChange } = loadUserscript();
		const app = new api.App();
		const bad = { version: 2, items: [{ type: 'id', value: 'invalid' }] };
		gmStore.set('blocked_v2', actualInvalid ? bad : { version: 2, items: [{ type: 'handle', value: '@latest' }] });
		dispatchGMValueChange('blocked_v2', bad);
		assert.equal(app.storage.getReadStatus().ok, !actualInvalid);
		assert.equal(app.storage.all().length, actualInvalid ? 0 : 1);
	}
});

test('revision clock exhaustion rejects edits rather than reusing a revision', () => {
	const raw = { version: 2, items: [{ type: 'handle', value: '@old' }], sync: { clock: Number.MAX_SAFE_INTEGER - 1, entries: { 'h:@old': { revision: { clock: Number.MAX_SAFE_INTEGER - 1, writer: 'w' }, item: { type: 'handle', value: '@old' } } } } };
	const { api, gmStore } = loadUserscript({ gmStore: { blocked_v2: raw } });
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	const migratedV2 = JSON.stringify(gmStore.get('blocked_v2'));
	const migratedV3 = JSON.stringify(gmStore.get('blocked_v3'));
	assert.equal(storage.remove({ type: 'handle', value: '@old' }), false);
	assert.ok(storage.getLastSaveError());
	assert.equal(JSON.stringify(gmStore.get('blocked_v2')), migratedV2);
	assert.equal(JSON.stringify(gmStore.get('blocked_v3')), migratedV3);
});

test('ambiguous case-folded tombstones block migration without resurrecting rules', () => {
	const raw = { version: 2, items: [{ type: 'handle', value: '@Mixed' }], sync: { entries: { 'h:@mixed': { deleted: true, revision: { clock: 3, writer: 'w' } } } } };
	const { api, gmStore } = loadUserscript({ gmStore: { blocked_v2: raw } });
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	assert.equal(storage.getReadStatus().ok, false);
	assert.equal(storage.addHandle('@new'), false);
	assert.deepEqual(gmStore.get('blocked_v2'), raw);
});

test('invalid legacy handles prevent partial migration and preserve originals', () => {
	for (const legacy of [
		{ blockedHandles_v1: { version: 1, handles: ['@valid', 'invalid'] } },
		{ blockedHandles: ['@valid', 42] },
		{ blockedHandles: { unknown: '@valid' } }
	]) {
		const { api, gmStore } = loadUserscript({ gmStore: legacy });
		const storage = new api.StorageV2(new api.AppSettingsStorage());
		assert.equal(storage.getReadStatus().ok, false);
		assert.equal(gmStore.has('blocked_v2'), false);
		assert.equal(storage.addHandle('@new'), false);
	}
});

test('normalized sync keys do not bypass ambiguous tombstone detection', () => {
	const raw = { version: 2, items: [{ type: 'handle', value: '@Mixed' }], sync: { entries: {
		'h:@Mixed': { item: { type: 'handle', value: '@mixed' }, revision: { clock: 1, writer: 'w' } },
		'h:@mixed': { deleted: true, revision: { clock: 3, writer: 'w' } }
	} } };
	const { api, gmStore } = loadUserscript({ gmStore: { blocked_v2: raw } });
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	assert.equal(storage.getReadStatus().ok, false);
	assert.equal(storage.addHandle('@new'), false);
	assert.deepEqual(gmStore.get('blocked_v2'), raw);
});

test('invalid new handles cannot create a snapshot that locks future writes', () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	for (const handle of ['@', '@invalid handle']) assert.equal(storage.addHandle(handle), false);
	storage.setAll([{ type: 'handle', value: '@invalid handle' }]);
	assert.equal(storage.addHandle('@valid'), true);
	assert.equal(new api.StorageV2(settings).all()[0].value, '@valid');
	assert.equal(storage.addHandle('@next'), true);
});

test('invalid block-list storage reports that protection is unavailable', () => {
	const { api, document } = loadUserscript({ gmStore: { blocked_v2: { version: 9, items: [] } } });
	new api.App();
	assert.equal(document.querySelector('.tm-toast').textContent, api.t('storageDataInvalid'));
});

test('case-mismatched tombstones with an item cannot revive an ambiguous rule', () => {
	const raw = { version: 2, items: [{ type: 'handle', value: '@mixed' }], sync: { entries: {
		'h:@mixed': { deleted: true, item: { type: 'handle', value: '@Mixed' }, revision: { clock: 3, writer: 'w' } }
	} } };
	const { api, gmStore } = loadUserscript({ gmStore: { blocked_v2: raw } });
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	assert.equal(storage.getReadStatus().ok, false);
	assert.equal(storage.addHandle('@new'), false);
	assert.deepEqual(gmStore.get('blocked_v2'), raw);
});

test('block-list startup errors remain visible across navigation in every language', () => {
	const invalid = { version: 9, items: [] };
	const legacy = { blockedHandles_v1: { version: 1, handles: ['@legacy'] } };
	const scenarios = [
		{ seed: { blocked_v2: invalid }, message: 'storageDataInvalid' },
		{ seed: { blocked_v3: invalid }, message: 'storageDataInvalid' },
		{ seed: {}, readFailure: 'blocked_v3', message: 'storageReadFailed' },
		{ seed: legacy, writeFailure: 'blocked_v3', message: 'storageSaveFailed' },
		{ seed: legacy, writeFailure: 'blocked_v2', message: 'storageSyncIncomplete' }
	];
	for (const locale of ['en', 'ko', 'ja-jp', 'de-de', 'zh-cn', 'zh-tw', 'fr-fr', 'pt-br', 'ru-ru', 'id-id']) {
		for (const scenario of scenarios) {
			const { api, context, document, flushAnimationFrames, setLocation } = loadUserscript({
				gmStore: { lang: locale, ...scenario.seed }, deferAnimationFrames: true
			});
			const read = context.GM_getValue;
			const write = context.GM_setValue;
			context.GM_getValue = (key: string, fallback: unknown) => {
				if (key === scenario.readFailure) throw new Error('read unavailable');
				return read(key, fallback);
			};
			context.GM_setValue = (key: string, value: unknown) => {
				if (key === scenario.writeFailure) throw new Error('write unavailable');
				write(key, value);
			};
			const app = new api.App();
			flushAnimationFrames();
			assert.equal(document.querySelector('.tm-toast')?.textContent, api.t(scenario.message), locale);
			setLocation('https://www.youtube.com/watch?v=video-b');
			context.window.dispatchEvent({ type: 'yt-navigate-finish' });
			flushAnimationFrames();
			assert.equal(app._pageKey, 'watch:video-b');
			assert.equal(document.querySelector('.tm-toast')?.textContent, api.t(scenario.message), locale);
		}
	}
});
