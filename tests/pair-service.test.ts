import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';

function createService() {
	const { api, context } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	return {
		api,
		context,
		storage,
		pairStore,
		apiConfig,
		service: new api.PairService(storage, pairStore, apiConfig, settings)
	};
}

function createPairStore(raw: any = null) {
	const { api, gmStore } = loadUserscript({ gmStore: raw ? { pair_meta_v1: raw } : {} });
	const settings = new api.AppSettingsStorage();
	return { api, gmStore, store: new api.PairMetaStorage(settings) };
}

function pairSnapshot(gmStore: Map<string, unknown>) {
	return gmStore.get('pair_meta_v1');
}

test('pair lookup index stays synchronized with state changes', () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const pairStore = new api.PairMetaStorage(settings);
	pairStore.upsertPair({
		handle: '@alpha', ucid: 'UC1234567890', verifiedAt: Date.now(), status: 'verified', source: 'test'
	});
	assert.equal(pairStore.getPair('@ALPHA')?.ucid, 'UC1234567890');

	settings.setHandleCaseSensitive(true);
	assert.equal(pairStore.getPair('@ALPHA'), null);
	assert.equal(pairStore.getPair('@alpha')?.ucid, 'UC1234567890');

	pairStore.setAllLocal({
		version: 1,
		pairs: [{ handle: '@beta', ucid: 'UC0987654321', verifiedAt: Date.now(), status: 'verified', source: 'test' }]
	});
	assert.equal(pairStore.getPair('@alpha'), null);
	assert.equal(pairStore.getPair('@beta')?.ucid, 'UC0987654321');
	pairStore.removePair('@beta');
	assert.equal(pairStore.getPair('@beta'), null);
});

test('default pair update skips fresh verified pairs', async () => {
	const { storage, pairStore, service } = createService();
	storage.addHandle('@alpha');
	storage.addId('UC1234567890');
	pairStore.upsertPair({
		handle: '@alpha',
		ucid: 'UC1234567890',
		verifiedAt: Date.now(),
		status: 'verified',
		source: 'youtube-data-api-v3'
	});
	let resolveCalls = 0;
	service.resolveHandleToUcid = async () => {
		resolveCalls += 1;
		return { ucid: 'UC1234567890', source: 'youtube-data-api-v3' };
	};

	const stats = await service.updatePairs({ includeMissing: true });

	assert.equal(resolveCalls, 0);
	assert.equal(stats.skipped, 1);
	assert.equal(stats.items[0].outcome, 'skipped');
});

test('selected-handle pair update still forces refresh', async () => {
	const { storage, pairStore, service } = createService();
	storage.addHandle('@alpha');
	storage.addId('UC1234567890');
	pairStore.upsertPair({
		handle: '@alpha',
		ucid: 'UC1234567890',
		verifiedAt: Date.now(),
		status: 'verified',
		source: 'youtube-data-api-v3'
	});
	const seen: string[] = [];
	service.resolveUcidToHandle = async (handle: string) => {
		seen.push(handle);
		return { handle: '@alpha', ucid: 'UC1234567890', source: 'youtube-data-api-v3' };
	};

	const stats = await service.updatePairsForHandles(['@alpha']);

	assert.deepEqual(seen, ['UC1234567890']);
	assert.equal(stats.refreshed, 1);
});

test('pair update refreshes verified pairs after the configured interval', async () => {
	const { storage, pairStore, service } = createService();
	storage.addHandle('@alpha');
	storage.addId('UC1234567890');
	pairStore.upsertPair({
		handle: '@alpha',
		ucid: 'UC1234567890',
		verifiedAt: Date.now() - (11 * 60 * 1000),
		status: 'verified',
		source: 'youtube-channel-page'
	});
	let resolveCalls = 0;
	service.resolveUcidToHandle = async () => {
		resolveCalls += 1;
		return { handle: '@alpha', ucid: 'UC1234567890', source: 'youtube-channel-page' };
	};

	const stats = await service.updatePairs({ includeMissing: true });

	assert.equal(resolveCalls, 1);
	assert.equal(stats.refreshed, 1);
});

test('always interval refreshes verified pairs during each full update', async () => {
	const { storage, pairStore, service } = createService();
	storage.addHandle('@alpha');
	storage.addId('UC1234567890');
	pairStore.upsertPair({
		handle: '@alpha', ucid: 'UC1234567890', verifiedAt: Date.now(), status: 'verified', source: 'youtube-channel-page'
	});
	service.settings.setPairRefreshInterval('always');
	let resolveCalls = 0;
	service.resolveUcidToHandle = async () => {
		resolveCalls += 1;
		return { handle: '@alpha', ucid: 'UC1234567890', source: 'youtube-channel-page' };
	};

	await service.updatePairs({ includeMissing: true });
	await service.updatePairs({ includeMissing: true });

	assert.equal(resolveCalls, 2);
});

test('late pair results cannot restore handle rules removed or replaced during lookup', async () => {
	for (const change of ['remove', 'replace', 'remote']) {
		const { api, context, gmStore } = loadUserscript();
		const app = new api.App();
		app.storage.addHandle('@alpha');
		app.storage.addHandle('@keep');
		let finishLookup = () => {};
		let markStarted = () => {};
		const started = new Promise<void>(resolve => { markStarted = resolve; });
		app.pairService.resolveHandleToUcid = () => new Promise(resolve => {
			finishLookup = () => resolve({ ucid: 'UC1234567890', source: 'test' });
			markStarted();
		});
		const run = app.runPairUpdate('create', ['@alpha']);
		await started;
		if (change === 'remote') {
			const { api: remoteApi, gmStore: remoteStore } = loadUserscript({ gmStore: { blocked_v2: structuredClone(gmStore.get('blocked_v2')) } });
			const remoteStorage = new remoteApi.StorageV2(new remoteApi.AppSettingsStorage());
			remoteStorage.remove({ type: 'handle', value: '@alpha' });
			// Store the new value without dispatching this tab's listener yet.
			context.GM_setValue('blocked_v2', remoteStore.get('blocked_v2'));
		} else {
			assert.equal(app.removeHandleRule('@alpha'), true);
			if (change === 'replace') app.storage.addHandle('@alpha');
		}
		finishLookup();

		const result = await run;

		assert.equal(result.skipped, 1, change);
		assert.equal(result.created, 0, change);
		assert.equal(app.pairStore.getPair('@alpha'), null, change);
		assert.equal(app.storage.all().some((item: any) => item.type === 'id'), false, change);
	}
});

test('pair lookup validates persistent rules before applying the result', async () => {
	const { storage, service, context } = createService();
	storage.addHandle('@alpha');
	const read = context.GM_getValue;
	let blockReads = 0;
	context.GM_getValue = (key: string, fallback: unknown) => {
		if (key === 'blocked_v3') blockReads += 1;
		return read(key, fallback);
	};
	service.resolveHandleToUcid = async () => {
		assert.equal(blockReads, 0);
		return { ucid: 'UC1234567890', source: 'test' };
	};

	assert.equal((await service.createPairsForHandles(['@alpha'])).created, 1);
	assert.ok(blockReads > 0);
});

test('pair creation always resolves handle to UCID', async () => {
	const { storage, service } = createService();
	storage.addHandle('@alpha');
	let handleCalls = 0;
	service.resolveHandleToUcid = async () => {
		handleCalls += 1;
		return { ucid: 'UC1234567890', source: 'youtube-data-api-v3' };
	};

	const stats = await service.createMissingPairs();

	assert.equal(handleCalls, 1);
	assert.equal(stats.created, 1);
});

test('channel-page lookup normalizes and caches a handle result', async () => {
	const { service, context } = createService();
	let requests = 0;
	context.fetch = async (url: string) => {
		requests += 1;
		assert.equal(url, 'https://www.youtube.com/@alpha%20beta');
		return {
			ok: true,
			text: async () => '<script>var ytInitialData = {"metadata":{"channelMetadataRenderer":{"externalId":"UC1234567890","vanityChannelUrl":"https://www.youtube.com/@alpha%20beta"}}};</script>'
		};
	};

	const first = await service.resolveHandleToUcid('@alpha beta');
	const second = await service.resolveHandleToUcid('@alpha beta');

	assert.equal(first.ucid, 'UC1234567890');
	assert.equal(first.source, 'youtube-channel-page');
	assert.equal(second.ucid, first.ucid);
	assert.equal(second.source, first.source);
	assert.equal(requests, 1);
});

test('hung handle lookups time out with a distinct reason and can retry', async () => {
	const { service, context } = createService();
	service._lookupTimeoutMs = 5;
	context.fetch = async () => new Promise(() => {});
	let error: any = null;
	try { await service.resolveHandleToUcid('@alpha', { force: true }); } catch (reason) { error = reason; }
	assert.equal(error?.code, 'timeout');
	assert.match(error?.message, /시간이 초과|timed out/i);

	context.fetch = async () => ({ ok: true, text: async () => '<script>var ytInitialData = {"metadata":{"channelMetadataRenderer":{"externalId":"UC1234567890","vanityChannelUrl":"https://www.youtube.com/@alpha"}}};</script>' });
	const result = await service.resolveHandleToUcid('@alpha', { force: true });
	assert.equal(result.ucid, 'UC1234567890');
});

test('stalled response bodies also respect the lookup timeout', async () => {
	const { service, context } = createService();
	service._lookupTimeoutMs = 5;
	context.fetch = async () => ({ ok: true, text: async () => new Promise(() => {}) });
	let error: any = null;
	try { await service.resolveHandleToUcid('@alpha', { force: true }); } catch (reason) { error = reason; }
	assert.equal(error?.code, 'timeout');
});

test('cancelling a lookup aborts the request while its response is being read', async () => {
	const { service, context } = createService();
	const controller = new AbortController();
	let requestSignal: AbortSignal | undefined;
	let bodyStarted = () => {};
	const readingBody = new Promise<void>(resolve => { bodyStarted = resolve; });
	context.fetch = async (_url: string, init: RequestInit) => {
		requestSignal = init.signal ?? undefined;
		return {
			ok: true,
			text: () => new Promise((_resolve, reject) => {
				requestSignal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
				bodyStarted();
			})
		};
	};

	const lookup = service.resolveHandleToUcid('@alpha', { signal: controller.signal });
	await readingBody;
	controller.abort();

	let error: any = null;
	try { await lookup; } catch (reason) { error = reason; }
	assert.equal(error?.code, 'cancelled');
	assert.equal(requestSignal?.aborted, true);
});

test('lookup slot waits can be cancelled before a slot opens', async () => {
	const { service } = createService();
	service._activeLookups = 8;
	const controller = new AbortController();
	const waiting = service._withLookupSlot(async () => {}, controller.signal);
	controller.abort();
	let error: any = null;
	try { await waiting; } catch (reason) { error = reason; }
	assert.equal(error?.code, 'cancelled');
	service._activeLookups = 0;
});

test('API test preserves timeout and cancellation in saved diagnostics', async () => {
	const { api, service, apiConfig, context } = createService();
	apiConfig.setApiKey('test-key');
	service._lookupTimeoutMs = 5;
	context.fetch = async () => new Promise(() => {});
	const controller = new AbortController();
	controller.abort();
	for (const [category, signal] of [['timeout', null], ['cancelled', controller.signal]] as const) {
		const result = await service.testApiKey({ signal });
		assert.equal(result.category, category);
		assert.equal(apiConfig.setLastTestResult(result).ok, true);
		assert.equal(apiConfig.getLastTestResult().category, category);
		assert.equal(new api.ApiConfigStorage().getLastTestResult().category, category);
	}
});

test('cancelled pair runs stop queued lookups and report cancellation', async () => {
	const { storage, pairStore, service } = createService();
	storage.addHandle('@alpha');
	storage.addHandle('@beta');
	const controller = new AbortController();
	service._resolveChannelFromPage = async (_handle: string, _reverse: boolean, signal: AbortSignal) => {
		await new Promise<void>((_resolve, reject) => signal.addEventListener('abort', () => {
			const error: any = new Error('cancelled');
			error.code = 'cancelled';
			reject(error);
		}, { once: true }));
		return { ucid: 'UC1234567890', source: 'youtube-channel-page' };
	};
	const run = service.createPairsForHandles(['@alpha', '@beta'], { signal: controller.signal });
	await Promise.resolve();
	controller.abort();
	const stats = await run;
	assert.ok(stats.items.some((item: any) => item.reason === 'cancelled'));
	assert.equal(pairStore.getPair('@beta'), null);
});

test('concurrent pair additions converge without dropping either pair', () => {
	const left = createPairStore();
	const right = createPairStore();
	left.store.upsertPair({ handle: '@alpha', ucid: 'UC1234567890', verifiedAt: Date.now(), status: 'verified', source: 'left' });
	right.store.upsertPair({ handle: '@beta', ucid: 'UC0987654321', verifiedAt: Date.now(), status: 'verified', source: 'right' });

	right.store.mergeRemote(pairSnapshot(left.gmStore));
	left.store.mergeRemote(pairSnapshot(right.gmStore));

	assert.deepEqual(Array.from(left.store.allPairs(), (pair: any) => pair.handle).sort(), ['@alpha', '@beta']);
	assert.deepEqual(Array.from(right.store.allPairs(), (pair: any) => pair.handle).sort(), ['@alpha', '@beta']);
});

test('concurrent pair update and remove converge by revision', () => {
	const initial = {
		version: 1,
		enableUcidDetection: true,
		pairs: [{ handle: '@alpha', ucid: 'UC1234567890', verifiedAt: Date.now(), status: 'verified', source: 'initial' }]
	};
	const left = createPairStore(initial);
	const right = createPairStore(initial);
	left.store.upsertPair({ handle: '@alpha', ucid: 'UC0987654321', verifiedAt: Date.now(), status: 'verified', source: 'updated' });
	right.store.removePair('@alpha');

	left.store.mergeRemote(pairSnapshot(right.gmStore));
	right.store.mergeRemote(pairSnapshot(left.gmStore));

	assert.equal(JSON.stringify(left.store.allPairs()), JSON.stringify(right.store.allPairs()));
	assert.equal(left.store.getState().lastPairCheckAt, right.store.getState().lastPairCheckAt);
});

test('pair clear wins over stale entries while later additions survive', () => {
	const initial = {
		version: 1,
		pairs: [{ handle: '@old', ucid: 'UC1234567890', verifiedAt: Date.now(), status: 'verified', source: 'initial' }]
	};
	const clearer = createPairStore(initial);
	const staleWriter = createPairStore(initial);
	const staleSnapshot = pairSnapshot(staleWriter.gmStore);
	clearer.store.clearPairs();
	staleWriter.store.upsertPair({ handle: '@new', ucid: 'UC0987654321', verifiedAt: Date.now(), status: 'verified', source: 'new' });
	clearer.store.mergeRemote(staleSnapshot);
	clearer.store.mergeRemote(pairSnapshot(staleWriter.gmStore));

	assert.deepEqual(Array.from(clearer.store.allPairs(), (pair: any) => pair.handle), ['@new']);
});

test('empty remove and clear preserve tombstones against stale snapshots', () => {
	const initial = {
		version: 1,
		pairs: [{ handle: '@alpha', ucid: 'UC1234567890', verifiedAt: Date.now(), status: 'verified', source: 'initial' }]
	};
	const stale = createPairStore(initial);
	const staleSnapshot = pairSnapshot(stale.gmStore);
	const remover = createPairStore();
	remover.store.removePair('@alpha');
	assert.equal(remover.store.mergeRemote(staleSnapshot), false);
	assert.equal(remover.store.getPair('@alpha'), null);

	const clearer = createPairStore();
	clearer.store.clearPairs();
	assert.equal(clearer.store.mergeRemote(staleSnapshot), false);
	assert.equal(clearer.store.getPair('@alpha'), null);
});

test('pair metadata merge is idempotent and scalar revisions converge', () => {
	const left = createPairStore();
	const right = createPairStore();
	left.store.setUcidDetectionEnabled(true);
	left.store.setLastPairCheckAt(100);
	right.store.setUcidDetectionEnabled(false);
	right.store.setLastPairCheckAt(200);
	const remote = pairSnapshot(left.gmStore);

	assert.equal(right.store.mergeRemote(remote), true);
	const afterFirstMerge = JSON.stringify(right.store.getState());
	assert.equal(right.store.mergeRemote(remote), false);
	assert.equal(JSON.stringify(right.store.getState()), afterFirstMerge);
	left.store.mergeRemote(pairSnapshot(right.gmStore));
	assert.equal(JSON.stringify(left.store.getState()), JSON.stringify(right.store.getState()));
});

test('pair timestamp scalars keep the greatest value during merge', () => {
	const left = createPairStore();
	const right = createPairStore();
	left.store.setLastPairCheckAt(100);
	right.store.setLastPairCheckAt(200);
	left.store.mergeRemote(pairSnapshot(right.gmStore));
	right.store.mergeRemote(pairSnapshot(left.gmStore));
	assert.equal(left.store.getLastPairCheckAt(), 200);
	assert.equal(right.store.getLastPairCheckAt(), 200);
});

test('pair timestamp scalars never move backward locally', () => {
	const { store } = createPairStore();
	store.setLastPairCheckAt(200);
	store.setLastPairCheckAt(100);
	store.dismissNotification(200);
	store.dismissNotification(100);
	assert.equal(store.getLastPairCheckAt(), 200);
	assert.equal(store.getNotificationDismissedAt(), 200);
});

test('legacy pair snapshots merge without a version field', () => {
	const left = createPairStore();
	left.store.upsertPair({ handle: '@legacy', ucid: 'UC1234567890', verifiedAt: Date.now(), status: 'verified', source: 'legacy' });
	const right = createPairStore();
	assert.equal(right.store.mergeRemote({ pairs: (pairSnapshot(left.gmStore) as any).pairs }), true);
	assert.equal(right.store.getPair('@legacy')?.ucid, 'UC1234567890');
});

test('pair metadata merge rolls back local state when the merged write fails', () => {
	const left = createPairStore();
	left.store.upsertPair({ handle: '@alpha', ucid: 'UC1234567890', verifiedAt: Date.now(), status: 'verified', source: 'left' });
	const { api } = loadUserscript({ gmSetValue: () => { throw new Error('quota exceeded'); } });
	const right = new api.PairMetaStorage(new api.AppSettingsStorage());

	assert.equal(right.mergeRemote(pairSnapshot(left.gmStore)), false);
	assert.equal(right.getPair('@alpha'), null);
});

test('handle lookup cache retains only the most recent results', async () => {
	const { service } = createService();
	service._resolveChannelFromPage = async () => ({ ucid: 'UC1234567890', source: 'test' });

	for (let index = 0; index < 300; index += 1) {
		await service.resolveHandleToUcid(`@user${index}`, { force: true });
	}

	assert.equal(service._lookupCache.size, 256);
	assert.equal(service._lookupCache.has(JSON.stringify(['create', 'page', '@user0'])), false);
	assert.equal(service._lookupCache.has(JSON.stringify(['create', 'page', '@user299'])), true);
});

test('channel-page lookup falls back to API only when explicitly enabled', async () => {
	const { service, apiConfig, context } = createService();
	apiConfig.setApiKey('test-key');
	const requested: string[] = [];
	context.fetch = async (url: string) => {
		requested.push(url);
		if (url.startsWith('https://www.youtube.com/')) return { ok: false, status: 404, text: async () => '' };
		return { ok: true, json: async () => ({ items: [{ id: 'UC1234567890' }] }) };
	};

	let error = '';
	try { await service.resolveHandleToUcid('@alpha'); } catch (reason) { error = reason instanceof Error ? reason.message : String(reason); }
	assert.match(error, /다시 시도/);
	assert.equal(requested.length, 1);

	service.settings.setPairLookupMethod('create', 'page-api');
	const result = await service.resolveHandleToUcid('@alpha');
	assert.equal(result.source, 'youtube-data-api-v3');
	assert.equal(requested.length, 3);
});

test('new handle lookup respects the on-add setting', async () => {
	const { api } = loadUserscript();
	const handled: string[][] = [];
	const app = {
		_keywordPairInFlight: new Set(),
		_lastPairRunResult: null,
		settings: { isHandleCaseSensitive: () => false, isPairOnBlockEnabled: () => true },
		pairStore: { getPair: () => null },
		pairService: { createPairsForHandles: async (handles: string[]) => {
		handled.push(handles);
		return { created: 0, refreshed: 0, mismatches: 0, failed: 0, addedIds: 0, skipped: 0, items: [] };
		} },
		_scheduleKeywordRefresh: () => {}
	};

	api.App.prototype._resolveAddedHandle.call(app, '@alpha');
	await Promise.resolve();
	assert.equal(handled.length, 1);
	assert.equal(handled[0][0], '@alpha');

	app.settings.isPairOnBlockEnabled = () => false;
	api.App.prototype._resolveAddedHandle.call(app, '@beta');
	await Promise.resolve();
	assert.equal(handled.length, 1);
});

test('manual pair requests share an in-flight run instead of reporting a busy skip', async () => {
	const { api } = loadUserscript();
	let resolveRun: (value: any) => void = () => {};
	let calls = 0;
	const events: string[] = [];
	const stats = { created: 1, refreshed: 0, mismatches: 0, failed: 0, addedIds: 1, skipped: 0, items: [] };
	const app = {
		_pairRunPromise: null,
		pairService: { createMissingPairs: () => { calls += 1; return new Promise(resolve => { resolveRun = resolve; }); } },
		refreshAfterStorageChange: () => {},
		logger: { info: (message: string) => events.push(message), debug: (message: string) => events.push(message) }
	};
	const first = api.App.prototype.runPairUpdate.call(app, 'create');
	const second = api.App.prototype.runPairUpdate.call(app, 'create');
	assert.equal(first, second);
	assert.equal(calls, 1);
	assert.equal(events[0], 'Pair operation started');
	assert.ok(events.includes('Pair operation joined existing run'));
	assert.equal(events.includes('Pair operation completed'), false);
	resolveRun(stats);
	assert.equal((await first).created, 1);
	assert.equal(app._pairRunPromise, null);
	assert.ok(events.includes('Pair operation completed'));
});

test('app pair cancellation aborts the shared run signal', async () => {
	const { api } = loadUserscript();
	let receivedSignal: AbortSignal | null = null;
	let resolveRun: (value: any) => void = () => {};
	const app = {
		_pairRunPromise: null,
		_pairRunController: null,
		pairService: {
			createMissingPairs: ({ signal }: { signal: AbortSignal }) => {
				receivedSignal = signal;
				return new Promise(resolve => { resolveRun = resolve; });
			}
		},
		refreshAfterStorageChange: () => {},
		logger: { info: () => {}, warn: () => {} }
	};
	const run = api.App.prototype.runPairUpdate.call(app, 'create');
	await Promise.resolve();
	api.App.prototype.cancelPairUpdate.call(app);
	assert.equal((receivedSignal as any)?.aborted, true);
	resolveRun({ created: 0, refreshed: 0, mismatches: 0, failed: 1, addedIds: 0, skipped: 0, items: [] });
	await run;
	assert.equal(app._pairRunPromise, null);
});

test('automatic pair requests wait for an in-flight pair run', async () => {
	const { storage, pairStore, service } = createService();
	storage.addHandle('@alpha');
	storage.addHandle('@beta');
	let releaseFirst: () => void = () => {};
	let resolveCalls = 0;
	service.resolveHandleToUcid = async (handle: string) => {
		resolveCalls += 1;
		if (handle === '@alpha') await new Promise<void>(resolve => { releaseFirst = resolve; });
		return {
			ucid: handle === '@alpha' ? 'UC1234567890' : 'UC0987654321',
			source: 'youtube-channel-page'
		};
	};

	const first = service.createPairsForHandles(['@alpha']);
	const second = service.createPairsForHandles(['@beta']);
	await Promise.resolve();
	assert.equal(resolveCalls, 1);
	releaseFirst();

	assert.equal((await first).created, 1);
	assert.equal((await second).created, 1);
	assert.equal(resolveCalls, 2);
	assert.equal(pairStore.getPair('@beta')?.ucid, 'UC0987654321');
});

test('bulk pair lookup limits concurrency and preserves handle order', async () => {
	const { storage, service } = createService();
	const handles = Array.from({ length: 12 }, (_: unknown, index: number) => `@handle${index}`);
	for (const handle of handles) storage.addHandle(handle);
	let active = 0;
	let maxActive = 0;
	service.resolveHandleToUcid = async (handle: string) => {
		const index = handles.indexOf(handle);
		active += 1;
		maxActive = Math.max(maxActive, active);
		await new Promise(resolve => setTimeout(resolve, handles.length - index));
		active -= 1;
		return { ucid: `UC${String(index).padStart(10, '0')}`, source: 'youtube-data-api-v3' };
	};

	const stats = await service.createPairsForHandles(handles);

	assert.equal(maxActive, 8);
	assert.equal(stats.items.map((item: { handle: string }) => item.handle).join(','), handles.join(','));
	assert.equal(stats.created, handles.length);
});

test('api config tracks repeated quota failures for guidance', () => {
	const { api } = loadUserscript();
	const apiConfig = new api.ApiConfigStorage();

	apiConfig.setLastTestResult({
		checkedAt: 1000,
		ok: false,
		category: 'quota',
		httpStatus: 403,
		message: 'quota exceeded'
	});
	assert.equal(apiConfig.getQuotaGuidance(), null);

	apiConfig.setLastTestResult({
		checkedAt: 2000,
		ok: false,
		category: 'quota',
		httpStatus: 403,
		message: 'quota exceeded'
	});

	const guidance = apiConfig.getQuotaGuidance();
	assert.equal(guidance.count, 2);
	assert.equal(guidance.lastFailureAt, 2000);
	assert.equal(guidance.resetAt, 86402000);
});

test('pair notice stays dismissed for the stale interval', () => {
	const { storage, pairStore, service } = createService();
	const now = Date.now();
	const dayMs = 24 * 60 * 60 * 1000;
	storage.addHandle('@alpha');
	storage.addId('UC1234567890');
	pairStore.setUcidDetectionEnabled(true);
	pairStore.upsertPair({
		handle: '@alpha',
		ucid: 'UC1234567890',
		verifiedAt: now - (8 * dayMs),
		status: 'verified',
		source: 'youtube-data-api-v3'
	});

	pairStore.dismissNotification(now - (2 * dayMs));
	assert.equal(service.shouldNotify(), false);

	pairStore.setAllLocal({ ...pairStore.getState(), pairNotificationDismissedAt: now - (8 * dayMs) });
	assert.equal(service.shouldNotify(), true);
});

test('pair notice accepts a precomputed summary', () => {
	const { pairStore, service } = createService();
	pairStore.setUcidDetectionEnabled(true);
	service.getSummary = () => { throw new Error('summary recomputed'); };

	assert.equal(service.shouldNotify({ stale: 1, mismatch: 0 }), true);
});

test('pair notice waits after a recent pair check', () => {
	const { storage, pairStore, service } = createService();
	const now = Date.now();
	const dayMs = 24 * 60 * 60 * 1000;
	storage.addHandle('@alpha');
	storage.addId('UC1234567890');
	pairStore.setUcidDetectionEnabled(true);
	pairStore.upsertPair({
		handle: '@alpha',
		ucid: 'UC1234567890',
		verifiedAt: now - (8 * dayMs),
		status: 'verified',
		source: 'youtube-data-api-v3'
	});

	pairStore.setLastPairCheckAt(now - (2 * dayMs));
	assert.equal(service.shouldNotify(), false);

	pairStore.setAllLocal({ ...pairStore.getState(), lastPairCheckAt: now - (8 * dayMs) });
	assert.equal(service.shouldNotify(), true);
});

test('invalid handle from UCID lookup preserves existing rules and pair', async () => {
	const { storage, pairStore, service } = createService();
	const ucid = 'UC1234567890';
	storage.addHandle('@alpha');
	storage.addId(ucid);
	pairStore.upsertPair({ handle: '@alpha', ucid, verifiedAt: 1, status: 'verified' });
	service.resolveUcidToHandle = async () => ({ ucid, handle: '@bad handle', source: 'test' });
	const result = await service.updatePairsForHandles(['@alpha']);
	assert.equal(result.refreshed, 0);
	assert.ok(result.failed > 0);
	assert.ok(storage.all().some((item: any) => item.value === '@alpha'));
	assert.ok(storage.all().some((item: any) => item.value === ucid));
	assert.equal(pairStore.getPair('@alpha')?.ucid, ucid);
	assert.equal(pairStore.getPair('@bad handle'), null);
});
