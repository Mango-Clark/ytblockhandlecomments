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
	const result = store.upsertPair({ handle: '@alpha', uid: 'UC1234567890', status: 'verified', verifiedAt: Date.now(), source: 'test' });
	assert.equal(result.ok, false);
	assert.equal(store.getPair('@alpha'), null);
	store.setUidDetectionEnabled(true);
	assert.equal(store.isUidDetectionEnabled(), false);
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
		app.pairStore.upsertPair({ handle, uid, status: 'verified', verifiedAt: Date.now() });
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
	const addPair = (handle: string, uid: string) => app.pairStore.upsertPair({ handle, uid, status: 'verified', verifiedAt: Date.now() });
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
	app.pairStore.upsertPair({ handle: '@Mixed', uid, status: 'verified', verifiedAt: Date.now() });
	const { api: peerApi } = loadUserscript({ gmStore: Object.fromEntries(gmStore) });
	const peer = new peerApi.App();

	app.settings.setHandleCaseSensitive(true);
	app.storage.addHandle('@mixed');
	assert.equal(app.removeHandleRule('@mixed'), true);
	assert.deepEqual(Array.from(app.storage.all(), (item: any) => item.value), ['@Mixed', uid]);

	peer.pairStore.mergeRemote(gmStore.get('pair_meta_v1'));
	assert.equal(peer.pairStore.getPair('@Mixed')?.uid, uid);
	const { api: reopened } = loadUserscript({ gmStore: Object.fromEntries(gmStore) });
	const reloaded = new reopened.App();
	assert.equal(reloaded.pairStore.getPair('@Mixed')?.uid, uid);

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
	app.pairStore.upsertPair({ handle: '@alpha', uid, status: 'verified', verifiedAt: Date.now() });
	const write = context.GM_setValue;
	let pairWrites = 0;
	context.GM_setValue = (key: string, value: any) => {
		if (key === 'blocked_v2') throw new Error('quota exceeded');
		if (key === 'pair_meta_v1') pairWrites += 1;
		write(key, value);
	};

	assert.equal(app.removeHandleRule('@alpha'), false);
	assert.equal(app.storage.all().length, 2);
	assert.equal(app.pairStore.getPair('@alpha')?.uid, uid);
	assert.equal(pairWrites, 0);
});

test('single, bulk, and full deletion preserve rules when pair storage rejects a write', () => {
	for (const operation of ['remove', 'bulk', 'clear']) {
		const { api, context, gmStore } = loadUserscript();
		const app = new api.App();
		const uid = 'UC1234567890';
		app.settings.setHandleCaseSensitive(true);
		app.storage.addHandle('@Alpha');
		app.storage.addHandle('@alpha');
		app.storage.addId(uid);
		app.pairStore.upsertPair({ handle: '@Alpha', uid, status: 'verified', verifiedAt: Date.now() });
		app.settings.setHandleCaseSensitive(false);
		const write = context.GM_setValue;
		context.GM_setValue = (key: string, value: any) => {
			if (key === 'pair_meta_v1') throw new Error('quota exceeded');
			write(key, value);
		};
		const remove = () => operation === 'clear' ? app.clearAllEntries()
			: operation === 'bulk' ? app.removeEntries(app.storage.all()) : app.removeHandleRule('@Alpha');

		assert.equal(remove(), false, operation);
		assert.deepEqual(Array.from(app.storage.allStoredRules(), (item: any) => item.value), ['@Alpha', '@alpha', uid], operation);
		assert.equal(app.pairStore.allPairs().length, 1, operation);
		const { api: reopened } = loadUserscript({ gmStore: { blocked_v2: gmStore.get('blocked_v2') } });
		assert.deepEqual(Array.from(new reopened.StorageV2(new reopened.AppSettingsStorage()).allStoredRules(), (item: any) => item.value), ['@Alpha', '@alpha', uid], operation);

		context.GM_setValue = write;
		assert.equal(remove(), true, operation);
		assert.equal(app.storage.allStoredRules().length, 0, operation);
		assert.equal(app.pairStore.allPairs().length, 0, operation);
	}
});

test('pair updates report metadata persistence failures without success counts', async () => {
	const { api } = loadUserscript({
		gmStore: { blocked_v2: { version: 2, items: [{ type: 'handle', value: '@alpha' }] } },
		gmSetValue: () => { throw new Error('quota exceeded'); }
	});
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	service.resolveHandle = async () => ({ uid: 'UC1234567890', source: 'test' });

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
	storage.addHandle('@alpha');
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	service.resolveHandle = async () => ({ uid: 'UC1234567890', source: 'test' });
	pairStore.setLastPairCheckAt = () => ({ ok: false, value: pairStore.getState(), error: new Error('quota exceeded') });

	const stats = await service.createPairsForHandles(['@alpha']);
	assert.equal(stats.created, 1);
	assert.equal(stats.failed, 1);
	assert.equal(stats.persistenceFailures, 1);
	assert.equal(pairStore.getPair('@alpha')?.uid, 'UC1234567890');
});

test('pair updates roll back metadata when the UID block write fails', async () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	storage.addHandle('@alpha');
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	service.resolveHandle = async () => ({ uid: 'UC1234567890', source: 'test' });
	storage.addIdResult = () => ({ ok: false, value: { items: storage.all(), added: false }, error: new Error('quota exceeded') });

	const stats = await service.createPairsForHandles(['@alpha']);
	assert.equal(stats.created, 0);
	assert.equal(stats.failed, 1);
	assert.equal(stats.persistenceFailures, 1);
	assert.equal(pairStore.getPair('@alpha'), null);
});

test('pair updates report rollback persistence failures', async () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	storage.addHandle('@alpha');
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	service.resolveHandle = async () => ({ uid: 'UC1234567890', source: 'test' });
	storage.addIdResult = () => ({ ok: false, value: { items: storage.all(), added: false }, error: new Error('quota exceeded') });
	pairStore.removePair = () => ({ ok: false, value: pairStore.getState(), error: new Error('rollback quota exceeded') });

	const stats = await service.createPairsForHandles(['@alpha']);
	assert.equal(stats.created, 0);
	assert.ok((stats.persistenceFailures || 0) >= 2);
	assert.equal(pairStore.getPair('@alpha')?.uid, 'UC1234567890');
});

test('pair updates can retry after a transient metadata write failure', async () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	storage.addHandle('@alpha');
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	service.resolveHandle = async () => ({ uid: 'UC1234567890', source: 'test' });
	let failed = true;
	const upsertPair = pairStore.upsertPair.bind(pairStore);
	pairStore.upsertPair = (pair: any) => {
		if (failed) { failed = false; return { ok: false, value: pairStore.getState(), error: new Error('quota exceeded') }; }
		return upsertPair(pair);
	};

	const first = await service.createPairsForHandles(['@alpha']);
	const second = await service.createPairsForHandles(['@alpha']);
	assert.equal(first.created, 0);
	assert.equal(second.created, 1);
	assert.equal(pairStore.getPair('@alpha')?.uid, 'UC1234567890');
});

test('pair mismatch rolls back both stores when the new UID write fails', async () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	storage.addHandle('@alpha');
	storage.addId('UC1111111111');
	pairStore.upsertPair({ handle: '@alpha', uid: 'UC1111111111', status: 'verified', verifiedAt: Date.now(), source: 'test' });
	service.resolveHandle = async () => ({ uid: 'UC2222222222', source: 'test' });
	storage.addIdResult = () => ({ ok: false, value: { items: storage.all(), added: false }, error: new Error('quota exceeded') });

	const stats = await service.updatePairsForHandles(['@alpha']);
	assert.equal(stats.mismatches, 0);
	assert.ok(stats.failed >= 1);
	assert.equal(pairStore.getPair('@alpha')?.uid, 'UC1111111111');
	assert.ok(storage.all().some((item: any) => item.type === 'id' && item.value === 'UC1111111111'));
	assert.equal(storage.all().some((item: any) => item.type === 'id' && item.value === 'UC2222222222'), false);
});

test('pair mismatch reports rollback failure when restoration fails', async () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const service = new api.PairService(storage, pairStore, new api.ApiConfigStorage(), settings);
	storage.addHandle('@alpha');
	storage.addId('UC1111111111');
	pairStore.upsertPair({ handle: '@alpha', uid: 'UC1111111111', status: 'verified', verifiedAt: Date.now(), source: 'test' });
	service.resolveHandle = async () => ({ uid: 'UC2222222222', source: 'test' });
	storage.addIdResult = () => ({ ok: false, value: { items: storage.all(), added: false }, error: new Error('quota exceeded') });
	const upsertPair = pairStore.upsertPair.bind(pairStore);
	let writes = 0;
	pairStore.upsertPair = (pair: any) => {
		writes += 1;
		return writes === 1
			? upsertPair(pair)
			: { ok: false, value: pairStore.getState(), error: new Error('rollback quota exceeded') };
	};

	const stats = await service.updatePairsForHandles(['@alpha']);
	assert.ok((stats.persistenceFailures || 0) >= 2);
	assert.equal(pairStore.getPair('@alpha')?.uid, 'UC2222222222');
});

test('imports can retry after a failed persistence attempt', async () => {
	const { api, document } = loadUserscript();
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	const manager = new api.BlockListManager({ storage, refreshAfterStorageChange: () => {} });
	const setAllResult = storage.setAllResult.bind(storage);
	let failed = true;
	storage.setAllResult = (items: any[]) => {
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
