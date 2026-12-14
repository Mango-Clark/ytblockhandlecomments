import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';

const UCID = 'UC1234567890';
const OTHER_UCID = 'UC0987654321';

function setup(options: any = {}) {
	const loaded = loadUserscript(options);
	const { api } = loaded;
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairs = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const service = new api.PairService(storage, pairs, apiConfig, settings);
	return { ...loaded, settings, storage, pairs, apiConfig, service };
}

function channelPage(ucid = UCID, handle = '@alpha') {
	return '<script>var ytInitialData = ' + JSON.stringify({ metadata: { channelMetadataRenderer: { externalId: ucid, vanityChannelUrl: 'https://www.youtube.com/' + handle } } }) + ';</script>';
}

function storedPair(handle = '@alpha', ucid = UCID) {
	return { handle, ucid, verifiedAt: 1000, status: 'verified', source: 'fixture', lastResolvedUcid: ucid, lastError: null };
}

test('each pairing operation has an independent lookup policy', () => {
	const { settings } = setup();
	assert.equal(settings.isPairOnBlockEnabled(), true);
	settings.setPairLookupMethod('create', 'api');
	settings.setPairLookupMethod('update', 'page-api');
	assert.equal(settings.getPairLookupMethod('create'), 'api');
	assert.equal(settings.getPairLookupMethod('update'), 'page-api');
	assert.equal(settings.getPairLookupMethod('onBlock'), 'page');
});

test('manual key requirements match lookup directions and fresh-pair eligibility', () => {
	const { settings, service, storage, pairs } = setup();
	storage.addHandle('@alpha');
	storage.addHandle('@missing');
	storage.addId(UCID);
	pairs.upsertPair({ ...storedPair(), verifiedAt: Date.now() });
	settings.setPairLookupMethod('create', 'api');
	settings.setPairLookupMethod('update', 'page');
	assert.equal(service.manualRunRequiresApi('create', ['@alpha']), false);
	assert.equal(service.manualRunRequiresApi('create'), true);
	assert.equal(service.manualRunRequiresApi('update', ['@missing']), true);
	assert.equal(service.manualRunRequiresApi('update', ['@alpha']), false);
	settings.setPairLookupMethod('create', 'page-api');
	settings.setPairLookupMethod('update', 'api');
	assert.equal(service.manualRunRequiresApi('update'), false);
	assert.equal(service.manualRunRequiresApi('update', ['@alpha']), true);
	storage.remove({ type: 'id', value: UCID });
	assert.equal(service.manualRunRequiresApi('create', ['@alpha']), true);
});

test('legacy lookup options migrate without changing refresh or on-block choices', () => {
	const { settings, gmStore } = setup({ gmStore: { app_settings_v1: { version: 1, handleLookupMethod: 'scraper', handleLookupFallbackApi: true, handleLookupInterval: 'custom', handleLookupCustomSeconds: 123, handleLookupOnAdd: false, pairUpdateUidCheck: true } } });
	for (const stage of ['create', 'update', 'onBlock']) assert.equal(settings.getPairLookupMethod(stage), 'page-api');
	assert.equal(settings.getPairRefreshIntervalSeconds(), 123);
	assert.equal(settings.isPairOnBlockEnabled(), false);
	const snapshot = gmStore.get('app_settings_v1') as any;
	assert.equal(snapshot.version, 2);
	assert.equal('pairUpdateUidCheck' in snapshot, false);
	assert.equal('handleLookupMethod' in snapshot, false);
});

test('legacy pair arrays and sync entries migrate while preserving deletion revisions', () => {
	const revision = { clock: 9, writer: 'legacy' };
	const legacy = { handle: '@alpha', uid: UCID, lastResolvedUid: UCID, verifiedAt: 1000, status: 'verified', source: 'old' };
	const { api, settings, pairs, gmStore } = setup({ gmStore: { pair_meta_v1: {
		version: 1, enableUidDetection: true, pairs: [legacy],
		sync: { clock: 9, pairs: { '@alpha': { revision, item: legacy }, '@removed': { revision, deleted: true } }, scalars: { enableUidDetection: { revision, value: true } } }
	} } });
	assert.equal(pairs.getPair('@alpha').ucid, UCID);
	assert.equal(pairs.isUcidDetectionEnabled(), true);
	const snapshot = gmStore.get('pair_meta_v1') as any;
	assert.equal(snapshot.version, 2);
	assert.equal(snapshot.sync.pairs['@removed'].deleted, true);
	assert.equal(snapshot.sync.pairs['@alpha'].revision.clock, 9);
	assert.equal(snapshot.sync.scalars.enableUcidDetection.revision.writer, 'legacy');
	assert.equal('uid' in snapshot.sync.pairs['@alpha'].item, false);
	assert.equal('enableUidDetection' in snapshot.sync.scalars, false);
	const reloaded = new api.PairMetaStorage(settings);
	assert.equal(reloaded.mergeRemote(snapshot), false);
	assert.equal(reloaded.getPair('@alpha').ucid, UCID);
});

test('canonical UCID fields take priority over legacy aliases', () => {
	const { pairs } = setup({ gmStore: { pair_meta_v1: { version: 1, enableUcidDetection: false, enableUidDetection: true, pairs: [{ ...storedPair(), uid: OTHER_UCID, lastResolvedUcid: null, lastResolvedUid: OTHER_UCID }] } } });
	assert.equal(pairs.isUcidDetectionEnabled(), false);
	assert.equal(pairs.getPair('@alpha').ucid, UCID);
	assert.equal(pairs.getPair('@alpha').lastResolvedUcid, null);
});

test('rejected migrations preserve the stored legacy snapshot', () => {
	const legacy = { version: 1, pairs: [{ handle: '@alpha', uid: UCID }] };
	const { pairs, gmStore } = setup({ gmStore: { pair_meta_v1: legacy }, gmSetValue: () => { throw new Error('write failed'); } });
	assert.equal(gmStore.get('pair_meta_v1'), legacy);
	assert.ok(pairs.getLastSaveError());
	assert.equal(pairs.getPair('@alpha').ucid, UCID);
});

test('channel-page lookup uses only channel-owned metadata in both directions', async () => {
	const { service, context } = setup();
	const requests: string[] = [];
	context.fetch = async (url: string) => { requests.push(url); return { ok: true, text: async () => channelPage() }; };
	assert.equal((await service.resolveHandleToUcid('@alpha')).ucid, UCID);
	assert.equal((await service.resolveUcidToHandle(UCID)).handle, '@alpha');
	assert.equal(requests.join(','), 'https://www.youtube.com/@alpha,https://www.youtube.com/channel/' + UCID);
	context.fetch = async () => ({ ok: true, text: async () => '<script>var ytInitialData = {"contents":{"channelId":"' + UCID + '"}};</script>' });
	await assert.rejects(service.resolveHandleToUcid('@unrelated'));
});

test('reverse API lookup requests snippet and rejects missing handles or wrong UCIDs', async () => {
	const { service, settings, apiConfig, context } = setup();
	settings.setPairLookupMethod('update', 'api');
	apiConfig.setApiKey('test-key');
	let channel: any = { id: UCID, snippet: { customUrl: '@latest' } };
	context.fetch = async (url: string) => {
		const query = new URL(url).searchParams;
		assert.equal(query.get('part'), 'id,snippet');
		assert.equal(query.get('id'), UCID);
		assert.equal(query.has('forHandle'), false);
		return { ok: true, json: async () => ({ items: [channel] }) };
	};
	assert.equal((await service.resolveUcidToHandle(UCID)).handle, '@latest');
	for (const invalid of [{ id: UCID, snippet: { customUrl: 'legacy-name' } }, { id: OTHER_UCID, snippet: { customUrl: '@latest' } }, { id: UCID }]) {
		channel = invalid;
		await assert.rejects(service.resolveUcidToHandle(UCID, { force: true }));
	}
});

test('cancelled page requests never fall back to API', async () => {
	const { service, settings, apiConfig } = setup();
	settings.setPairLookupMethod('create', 'page-api');
	apiConfig.setApiKey('test-key');
	const events: Array<{ message: string; detail: any }> = [];
	service.logger = { debug: (message: string, detail: any) => events.push({ message, detail }) };
	service._resolveChannelFromPage = async () => { throw Object.assign(new Error('cancelled'), { code: 'cancelled' }); };
	service._resolveChannelFromApi = async () => { throw new Error('API must not be called'); };
	await assert.rejects(service.resolveHandleToUcid('@alpha'), (error: any) => error.code === 'cancelled');
	assert.equal(events.some(event => event.message === 'Pair API fallback started'), false);
	assert.equal(events.find(event => event.message === 'Pair lookup failed')?.detail.reason, 'cancelled');
});

test('pair progress is emitted before lookup completion and excludes identifiers', async () => {
	const { service, storage, context } = setup();
	const events: Array<{ message: string; detail: any }> = [];
	service.logger = { debug: (message: string, detail: any) => events.push({ message, detail }), warn: (message: string, detail: any) => events.push({ message, detail }) };
	storage.addHandle('@alpha');
	let release: (response: any) => void = () => {};
	context.fetch = () => new Promise(resolve => { release = resolve; });
	const pending = service.createPairsForHandles(['@alpha']);
	assert.ok(events.some(event => event.message === 'Pair batch started'));
	const start = events.find(event => event.message === 'Pair page request started');
	assert.equal(start?.detail.direction, 'handle-to-ucid');
	assert.equal(start?.detail.run, 1);
	assert.equal(start?.detail.item, 1);
	assert.equal(start?.detail.total, 1);
	assert.equal(events.some(event => event.message === 'Pair batch finished'), false);
	release({ ok: true, status: 200, text: async () => channelPage() });
	assert.equal((await pending).created, 1);
	assert.ok(events.some(event => event.message === 'Pair item completed'));
	assert.ok(events.some(event => event.message === 'Pair batch finished'));
	assert.equal(JSON.stringify(events).includes('@alpha'), false);
	assert.equal(JSON.stringify(events).includes(UCID), false);
});

test('reverse fallback logs share request IDs without exposing API keys or raw errors', async () => {
	const { service, storage, pairs, settings, apiConfig, context } = setup();
	const events: Array<{ message: string; detail: any }> = [];
	service.logger = { debug: (message: string, detail: any) => events.push({ message, detail }) };
	storage.addHandle('@alpha'); storage.addId(UCID); pairs.upsertPair(storedPair());
	settings.setPairLookupMethod('update', 'page-api'); apiConfig.setApiKey('private-test-key');
	context.fetch = async (url: string) => url.includes('googleapis')
		? { ok: true, status: 200, json: async () => ({ items: [{ id: UCID, snippet: { customUrl: '@latest' } }] }) }
		: { ok: true, status: 200, text: async () => '<html>private-response-text</html>' };
	assert.equal((await service.updatePairsForHandles(['@alpha'])).refreshed, 1);
	const fallback = events.find(event => event.message === 'Pair API fallback started');
	const completed = events.find(event => event.message === 'Pair lookup completed');
	assert.equal(fallback?.detail.direction, 'ucid-to-handle');
	assert.equal(fallback?.detail.request, completed?.detail.request);
	assert.equal(fallback?.detail.item, completed?.detail.item);
	for (const sensitive of ['@alpha', '@latest', UCID, 'private-test-key', 'private-response-text', 'https://']) assert.equal(JSON.stringify(events).includes(sensitive), false);
});

test('cache separates stages and invalidates on policy and key changes', async () => {
	const { service, settings, apiConfig } = setup();
	const events: string[] = [];
	service.logger = { debug: (message: string) => events.push(message) };
	let calls = 0;
	service._resolveChannelFromPage = async () => { calls++; return { ucid: UCID, handle: '@alpha', source: 'page' }; };
	service._resolveChannelFromApi = async () => { calls++; return { ucid: UCID, handle: '@alpha', source: 'api' }; };
	await service.resolveHandleToUcid('@alpha');
	await service.resolveHandleToUcid('@alpha');
	assert.equal(calls, 1);
	assert.ok(events.includes('Pair lookup cache hit'));
	await service.resolveHandleToUcid('@alpha', { stage: 'onBlock' });
	assert.equal(calls, 2);
	settings.setPairLookupMethod('create', 'api');
	apiConfig.setApiKey('first-key');
	await service.resolveHandleToUcid('@alpha');
	apiConfig.setApiKey('second-key');
	await service.resolveHandleToUcid('@alpha');
	assert.equal(calls, 4);
});

test('timeout progress reports only a bounded reason code', async () => {
	const { service } = setup();
	const events: Array<{ message: string; detail: any }> = [];
	service.logger = { debug: (message: string, detail: any) => events.push({ message, detail }) };
	service._resolveChannelFromPage = async () => { throw Object.assign(new Error('private-error @alpha'), { code: 'timeout' }); };
	await assert.rejects(service.resolveHandleToUcid('@alpha'), (error: any) => error.code === 'timeout');
	assert.equal(events.find(event => event.message === 'Pair lookup failed')?.detail.reason, 'timeout');
	assert.equal(JSON.stringify(events).includes('private-error'), false);
	assert.equal(JSON.stringify(events).includes('@alpha'), false);
});

test('case-sensitive pairing preserves a distinct spelling already occupying its legacy slot', () => {
	const { pairs, settings, gmStore } = setup();
	pairs.upsertPair(storedPair('@Mixed'));
	settings.setHandleCaseSensitive(true);
	pairs.upsertPair(storedPair('@mixed', OTHER_UCID));

	const reloaded = setup({ gmStore: Object.fromEntries(gmStore) });
	assert.equal(reloaded.pairs.getPair('@Mixed')?.ucid, UCID);
	assert.equal(reloaded.pairs.getPair('@mixed')?.ucid, OTHER_UCID);
	assert.equal(reloaded.pairs.removePair('@mixed').ok, true);
	assert.equal(reloaded.pairs.getPair('@Mixed')?.ucid, UCID);
	assert.equal(reloaded.pairs.getPair('@mixed'), null);
});

test('switching back to exact matching restores both stored pairs without revising them', () => {
	const { pairs, settings, gmStore } = setup();
	const key = 'pair_meta_v1';
	settings.setHandleCaseSensitive(true);
	pairs.upsertPair(storedPair('@Mixed'));
	pairs.upsertPair(storedPair('@mixed', OTHER_UCID));
	settings.setHandleCaseSensitive(false);
	assert.equal(pairs.setLastPairCheckAt(100).ok, true);
	assert.equal(pairs.allPairs().length, 1);
	assert.equal(pairs.allStoredPairs().length, 2);
	const persisted = gmStore.get(key);
	const revision = pairs._revision;

	settings.setHandleCaseSensitive(true);
	assert.equal(pairs.getPair('@Mixed')?.ucid, UCID);
	assert.equal(pairs.getPair('@mixed')?.ucid, OTHER_UCID);
	assert.equal(pairs.getState().pairs.length, 2);
	assert.equal(pairs._revision, revision);
	assert.equal(gmStore.get(key), persisted);

	settings.setHandleCaseSensitive(false);
	assert.equal(pairs.allPairs().length, 1);
	settings.setHandleCaseSensitive(true);
	assert.equal(pairs.setLastPairCheckAt(200).ok, true);
	assert.equal(pairs.allPairs().length, 2);
	assert.deepEqual((gmStore.get(key) as any).sync.pairs, (persisted as any).sync.pairs);
});

test('UCID renames retire the old pair under its legacy case-insensitive storage key', async () => {
	const { service, storage, pairs, settings, gmStore } = setup();
	storage.addHandle('@Mixed');
	storage.addId(UCID);
	pairs.upsertPair(storedPair('@Mixed'));
	settings.setHandleCaseSensitive(true);
	service.resolveUcidToHandle = async () => ({ ucid: UCID, handle: '@new', source: 'page' });
	assert.equal((await service.updatePairsForHandles(['@Mixed'])).refreshed, 1);
	const reloaded = setup({ gmStore: Object.fromEntries(gmStore) });
	assert.equal(reloaded.pairs.getPair('@Mixed'), null);
	assert.equal(reloaded.pairs.getPair('@new')?.ucid, UCID);
	assert.deepEqual(Array.from(reloaded.storage.all(), (item: any) => item.value).sort(), ['@new', UCID]);
});

test('a case-insensitive pair update preserves a different channel with the same folded handle', async () => {
	const { service, storage, pairs, settings, gmStore } = setup();
	settings.setHandleCaseSensitive(true);
	for (const [handle, ucid] of [['@Mixed', UCID], ['@mixed', OTHER_UCID]]) {
		assert.equal(storage.addHandle(handle), true);
		assert.equal(storage.addId(ucid), true);
		assert.equal(pairs.upsertPair(storedPair(handle, ucid)).ok, true);
	}
	settings.setHandleCaseSensitive(false);
	service.resolveUcidToHandle = async (ucid: string) => {
		assert.equal(ucid, UCID);
		return { ucid, handle: '@renamed', source: 'page' };
	};
	assert.equal((await service.updatePairsForHandles(['@Mixed'])).refreshed, 1);
	const reloaded = setup({ gmStore: Object.fromEntries(gmStore) });
	assert.deepEqual(Array.from(reloaded.storage.allStoredRules(), (item: any) => item.value).sort(), ['@mixed', '@renamed', OTHER_UCID, UCID]);
	assert.equal(reloaded.pairs.getPair('@mixed')?.ucid, OTHER_UCID);
	assert.equal(reloaded.pairs.getPair('@renamed')?.ucid, UCID);
});

test('updates replace the old handle without changing its UCID', async () => {
	const { service, storage, pairs } = setup();
	storage.addHandle('@alpha'); storage.addId(UCID); pairs.upsertPair(storedPair());
	service.resolveUcidToHandle = async (ucid: string) => { assert.equal(ucid, UCID); return { ucid, handle: '@latest', source: 'page' }; };
	service.resolveHandleToUcid = async () => { throw new Error('Old handle must not be re-resolved'); };
	const stats = await service.updatePairsForHandles(['@alpha']);
	assert.equal(stats.refreshed, 1);
	assert.equal(stats.items[0].direction, 'ucid-to-handle');
	assert.equal(pairs.getPair('@alpha'), null);
	assert.equal(pairs.getPair('@latest').ucid, UCID);
	assert.equal(storage.all().filter((item: any) => item.type === 'handle').map((item: any) => item.value).join(','), '@latest');
	assert.equal(storage.all().filter((item: any) => item.type === 'id').map((item: any) => item.value).join(','), UCID);
	assert.equal(pairs._snapshot().sync.pairs['@alpha'].deleted, true);
});

test('lookup failures and handle conflicts preserve existing blocking', async () => {
	const { service, storage, pairs } = setup();
	storage.addHandle('@alpha'); storage.addId(UCID); pairs.upsertPair(storedPair());
	pairs.upsertPair(storedPair('@occupied', OTHER_UCID));
	service.resolveUcidToHandle = async () => ({ ucid: UCID, handle: '@occupied', source: 'page' });
	assert.equal((await service.updatePairsForHandles(['@alpha'])).failed, 1);
	assert.equal(pairs.getPair('@alpha').ucid, UCID);
	assert.equal(pairs.getPair('@occupied').ucid, OTHER_UCID);
	service.resolveUcidToHandle = async () => { throw new Error('channel unavailable'); };
	const failed = await service.updatePairsForHandles(['@alpha']);
	assert.equal(failed.failed, 1);
	assert.equal(failed.items[0].direction, 'ucid-to-handle');
	assert.ok(storage.all().some((item: any) => item.value === '@alpha'));
});

test('a rename cannot take a rule linked to another UCID using a different case spelling', async () => {
	const { service, storage, pairs } = setup();
	storage.addHandle('@alpha');
	storage.addHandle('@occupied');
	pairs.upsertPair(storedPair());
	pairs.upsertPair(storedPair('@Occupied', OTHER_UCID));
	service.resolveUcidToHandle = async () => ({ ucid: UCID, handle: '@occupied', source: 'page' });
	assert.equal((await service.updatePairsForHandles(['@alpha'])).failed, 1);
	assert.equal(pairs.getPair('@alpha').ucid, UCID);
	assert.equal(pairs.getPair('@occupied').ucid, OTHER_UCID);
	assert.deepEqual(Array.from(storage.allStoredRules(), (item: any) => item.value), ['@alpha', '@occupied']);
});

test('pair updates do not choose an arbitrary UCID for an ambiguous rule spelling', async () => {
	const { service, settings, storage, pairs } = setup();
	settings.setHandleCaseSensitive(true);
	pairs.upsertPair(storedPair('@Mixed', UCID));
	pairs.upsertPair(storedPair('@mixed', OTHER_UCID));
	storage.addHandle('@MIXED');
	settings.setHandleCaseSensitive(false);
	let reverseLookups = 0;
	service.resolveUcidToHandle = async () => { reverseLookups += 1; throw new Error('Unexpected reverse lookup'); };
	service.resolveHandleToUcid = async () => ({ ucid: UCID, handle: '@MIXED', source: 'page' });
	assert.equal((await service.updatePairsForHandles(['@MIXED'])).failed, 1);
	assert.equal(reverseLookups, 0);
	assert.deepEqual(Array.from(pairs.allStoredPairs(), (pair: any) => pair.ucid).sort(), [OTHER_UCID, UCID]);
	assert.deepEqual(Array.from(storage.allStoredRules(), (item: any) => item.value), ['@MIXED']);
});

test('a rule added during lookup can claim its exact pair spelling', async () => {
	const { service, storage, pairs } = setup();
	storage.addHandle('@mixed');
	pairs.upsertPair(storedPair('@Mixed'));
	service.resolveUcidToHandle = async () => {
		assert.equal(storage.setAllPreservingVariantsResult([...storage.allStoredRules(), { type: 'handle', value: '@Mixed' }]).ok, true);
		return { ucid: UCID, handle: '@renamed', source: 'page' };
	};
	assert.equal((await service.updatePairsForHandles(['@mixed'])).skipped, 1);
	assert.equal(pairs.getPair('@Mixed').ucid, UCID);
	assert.deepEqual(Array.from(storage.allStoredRules(), (item: any) => item.value).sort(), ['@Mixed', '@mixed']);
});

test('a block removed during lookup is not recreated', async () => {
	const { service, storage, pairs } = setup();
	storage.addHandle('@alpha');
	let release: () => void = () => {};
	service.resolveHandleToUcid = async () => { await new Promise<void>(resolve => { release = resolve; }); return { ucid: UCID, source: 'page' }; };
	const run = service.createPairsForHandles(['@alpha']);
	storage.remove({ type: 'handle', value: '@alpha' });
	release();
	assert.equal((await run).skipped, 1);
	assert.equal(pairs.getPair('@alpha'), null);
	assert.equal(storage.all().length, 0);
});

test('queued creation skips a pair completed by an earlier request', async () => {
	const { service, storage } = setup();
	storage.addHandle('@alpha');
	let release: () => void = () => {};
	let calls = 0;
	service.resolveHandleToUcid = async () => { calls++; await new Promise<void>(resolve => { release = resolve; }); return { ucid: UCID, source: 'page' }; };
	const first = service.createPairsForHandles(['@alpha'], { stage: 'onBlock' });
	const second = service.createPairsForHandles(['@alpha']);
	release();
	assert.equal((await first).created, 1);
	assert.equal((await second).skipped, 1);
	assert.equal(calls, 1);
});

test('failed pair rename planning preserves rules and can retry', async () => {
	const { service, storage, pairs } = setup();
	const events: Array<{ message: string; detail: any }> = [];
	service.logger = { warn: (message: string, detail: any) => events.push({ message, detail }) };
	storage.addHandle('@alpha'); storage.addId(UCID); pairs.upsertPair(storedPair());
	service.resolveUcidToHandle = async () => ({ ucid: UCID, handle: '@latest', source: 'page' });
	const replacePairs = pairs.replacePairs.bind(pairs);
	pairs.replacePairs = () => ({ ok: false, error: new Error('pair planning failed') });
	const first = await service.updatePairsForHandles(['@alpha']);
	assert.equal(first.refreshed, 0);
	assert.equal(first.items[0].direction, 'ucid-to-handle');
	const failure = events.find(event => event.message === 'Pair persistence failed');
	assert.equal(failure?.detail.run, 1);
	assert.equal(failure?.detail.item, 1);
	assert.equal(failure?.detail.direction, 'ucid-to-handle');
	assert.ok(first.persistenceFailures >= 1);
	assert.ok(storage.all().some((item: any) => item.value === '@alpha'));
	assert.equal(storage.all().some((item: any) => item.value === '@latest'), false);
	pairs.replacePairs = replacePairs;
	assert.equal((await service.updatePairsForHandles(['@alpha'])).refreshed, 1);
});

test('failed pair rename resumes on restart after a matching setting change and serializes other tabs', async () => {
	const shared = new Map<string, unknown>([['pair_meta_v1', { version: 2, pairs: [storedPair('@Alpha')] }]]);
	const access = {
		gmGetValue: (key: string, fallback: unknown) => shared.has(key) ? structuredClone(shared.get(key)) : fallback,
		gmSetValue: (key: string, value: unknown) => shared.set(key, structuredClone(value))
	};
	const { context, service, storage, settings } = setup(access);
	storage.addHandle('@Alpha');
	storage.addId(UCID);
	service.resolveUcidToHandle = async () => ({ ucid: UCID, handle: '@latest', source: 'page' });
	const { storage: peer, context: peerContext } = setup(access);
	peerContext.GM_setValue = (key: string, value: unknown) => {
		if (key === 'pair_meta_v1') throw new Error('pair metadata rejected');
		access.gmSetValue(key, value);
	};
	let rejected = false;
	context.GM_setValue = (key: string, value: unknown) => {
		if (key !== 'pair_meta_v1' || rejected) return access.gmSetValue(key, value);
		rejected = true;
		assert.equal(peer.clear(), false);
		assert.equal(peer.addHandle('@new'), false);
		throw new Error('pair metadata rejected');
	};

	const stats = await service.updatePairsForHandles(['@Alpha']);

	assert.equal(rejected, true);
	assert.equal(stats.refreshed, 0);
	assert.equal(stats.persistenceFailures, 1);
	assert.deepEqual(Array.from(storage.all(), (item: any) => item.value).sort(), ['@latest', UCID]);
	settings.setHandleCaseSensitive(true);
	assert.equal(settings.isHandleCaseSensitive(), true);
	const { storage: reloaded, settings: reloadedSettings, pairs: reloadedPairs } = setup(access);
	assert.equal(reloadedSettings.isHandleCaseSensitive(), true);
	assert.equal(reloaded.getSynchronizationStatus(), 'committed');
	assert.deepEqual(Array.from(reloaded.all(), (item: any) => item.value).sort(), ['@latest', UCID]);
	assert.equal(reloadedPairs.getPair('@latest')?.ucid, UCID);
	assert.equal(reloaded.addHandle('@new'), true);
});

test('update without a stored UCID reports its creation direction on failure', async () => {
	const { service, storage } = setup();
	storage.addHandle('@alpha');
	service.resolveHandleToUcid = async () => { throw new Error('channel unavailable'); };
	const stats = await service.updatePairsForHandles(['@alpha']);
	assert.equal(stats.failed, 1);
	assert.equal(stats.items[0].direction, 'handle-to-ucid');
});

test('successful storage refresh clears a previous transient write error', () => {
	const { storage } = setup();
	storage.addHandle('@alpha');
	storage._lastSaveError = new Error('previous failure');
	assert.equal(storage.refreshFromStorage(), true);
	assert.equal(storage.getLastSaveError(), null);
});

test('failed migration of an unversioned snapshot permits a later retry', () => {
	let fail = true;
	const legacy = { pairs: [{ handle: '@alpha', uid: UCID }] };
	const { pairs } = setup({ gmStore: { pair_meta_v1: legacy }, gmSetValue: () => { if (fail) throw new Error('temporary write failure'); } });
	assert.ok(pairs.getLastSaveError());
	fail = false;
	assert.equal(pairs.refreshFromStorage(), true);
	assert.equal(pairs.upsertPair(storedPair()).ok, true);
});

test('explicit keyword pairing uses the creation policy without starting an on-block request', async () => {
	const { api, settings, storage, pairs, apiConfig, service } = setup();
	settings.setPairLookupMethod('create', 'api');
	apiConfig.setApiKey('test-key');
	service._resolveChannelFromPage = async () => { throw new Error('On-block page policy must not run'); };
	service._resolveChannelFromApi = async () => ({ ucid: UCID, handle: '@alpha', source: 'api' });
	let pending: Promise<any> = Promise.resolve();
	const app = Object.assign(Object.create(api.App.prototype), {
		settings, storage, pairStore: pairs,
		pairService: { createPairsForHandles: (...args: any[]) => { pending = service.createPairsForHandles(...args); return pending; } },
		logger: { info: () => {} }, hider: { rebuildLookup: () => {} },
		_keywordPairInFlight: new Set(), _scheduleKeywordRefresh: () => {},
		_resolveAddedHandle: () => { throw new Error('Duplicate on-block lookup'); }
	});
	app._handleKeywordMatch({ handle: '@alpha', actions: { blockHandle: true, createPair: true } });
	assert.equal((await pending).created, 1);
	assert.equal(pairs.getPair('@alpha').source, 'api');
});

test('schema v2 pair changes reach the app cross-tab listener', () => {
	const { api, pairs, storage, settings, apiConfig, dispatchGMValueChange } = setup();
	let refreshes = 0;
	const app = Object.assign(Object.create(api.App.prototype), {
		pairStore: pairs, storage, settings, apiConfig,
		refreshAfterStorageChange: () => { refreshes++; }
	});
	app._syncAcrossTabs();
	dispatchGMValueChange('pair_meta_v1', { version: 2, enableUcidDetection: true, pairs: [storedPair()] });
	assert.equal(refreshes, 1);
	assert.equal(pairs.getPair('@alpha').ucid, UCID);
	assert.equal(pairs.isUcidDetectionEnabled(), true);
});

function managerSetup() {
	const loaded = setup();
	const { api, pairs, storage, settings, apiConfig, service } = loaded;
	const manager = new api.BlockListManager({
		pairStore: pairs, storage, settings, apiConfig, pairService: service,
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});
	return { ...loaded, manager };
}

test('settings navigation preserves unsaved logging input and translates all menu labels', () => {
	const { manager, api, document, setLang } = managerSetup();
	manager.openSettings();
	const navigation = document.querySelector('.tm-settings-nav');
	assert.equal(navigation.querySelectorAll('button').length, 8);
	const prefix = document.querySelector('[data-setting="console-log-prefix"]');
	prefix.value = 'unsaved-draft';
	prefix.dispatchEvent({ type: 'input' });
	const destination = navigation.querySelectorAll('button').find((button: any) => button.dataset.section === 'pairing');
	destination.click();
	assert.equal(destination.getAttribute('aria-current'), 'location');
	assert.equal(document.activeElement.id, 'tm-settings-pairing');
	setLang('en'); api.Dialog.refreshAll();
	assert.equal(prefix.value, 'unsaved-draft');
	assert.equal(destination.textContent, 'Pairing');
	assert.equal(document.querySelectorAll('select').filter((select: any) => select.dataset.setting?.startsWith('pair-lookup-')).length, 3);
	assert.equal(document.querySelectorAll('button').some((button: any) => button.textContent === 'Create Pair'), false);
});

test('list exposes pair operations without a key and returns from settings with its selection', async () => {
	const { manager, api, document, storage } = managerSetup();
	storage.addHandle('@alpha');
	manager._listViewState.selection = ['h:@alpha'];
	manager.openList();
	assert.equal(document.querySelectorAll('input').some((input: any) => input.type === 'password'), false);
	const create = document.querySelectorAll('button').find((button: any) => button.textContent === api.t('pairCreate'));
	assert.equal(create.disabled, false);
	const before = manager._listViewState.selection.join(',');
	document.querySelectorAll('button').find((button: any) => button.textContent === '설정 열기').click();
	const back = document.querySelectorAll('button').find((button: any) => button.textContent === '차단 목록으로 돌아가기');
	api.Dialog.refreshAll();
	assert.equal(back.textContent, '차단 목록으로 돌아가기');
	back.click();
	await Promise.resolve();
	assert.equal(document.querySelectorAll('.tm-dialog').length, 1);
	assert.equal(manager._listViewState.selection.join(','), before);
});


test('each settings destination has one section and pairing fields stay separate', () => {
	const { manager, document, api } = managerSetup();
	manager.openSettings();
	const sections = document.querySelectorAll('.tm-settings-list > .tm-setting-group');
	assert.equal(sections.length, 8);
	for (const button of document.querySelectorAll('.tm-settings-nav button')) {
		const section = document.querySelector('#' + button.getAttribute('aria-controls'));
		assert.ok(sections.includes(section));
		assert.equal(section.querySelectorAll('.tm-setting-controls').length, 1);
	}
	const pairing = document.querySelector('#tm-settings-pairing');
	assert.equal(pairing.querySelector('h4').textContent, '페어링');
	assert.equal(pairing.querySelectorAll('.tm-setting-field').length, 6);
	const lookupFields = pairing.querySelectorAll('select').map((select: any) => select.closest('.tm-setting-field'));
	assert.equal(new Set(lookupFields).size, 4);
	assert.ok(pairing.querySelector('input[data-setting="ucid-detection"]').closest('.tm-setting-checkbox'));
	const apiSection = document.querySelector('#tm-settings-api');
	assert.equal(apiSection.querySelector('input[type="password"]'), null);
	assert.ok(apiSection.querySelectorAll('button').some((button: any) => button.textContent === api.t('apiKeySave')));
});

test('custom pairing interval stays adjacent to its field and preserves its draft on refresh', () => {
	const { manager, document, settings, api, setLang } = managerSetup();
	settings.setPairRefreshInterval('custom', 123);
	manager.openSettings('pairing');
	const interval = document.querySelector('select[data-setting="handle-lookup-interval"]');
	const custom = document.querySelector('input[data-setting="pair-refresh-custom-seconds"]');
	assert.equal(custom.hidden, false);
	assert.equal(custom.closest('.tm-setting-field'), interval.closest('.tm-setting-field'));
	custom.value = '321';
	custom.dispatchEvent({ type: 'input' });
	setLang('en'); api.Dialog.refreshAll();
	api.Dialog.refreshAll('storage');
	assert.equal(custom.value, '321');
	assert.equal(custom.hidden, false);
	assert.equal(custom.getAttribute('aria-label'), 'Custom seconds');
	assert.equal(settings._state.pairRefreshCustomSeconds, 123);
	settings.setPairRefreshInterval('600');
	api.Dialog.refreshAll('storage');
	assert.equal(custom.hidden, true);
	settings.setPairRefreshInterval('custom');
	api.Dialog.refreshAll('storage');
	assert.equal(custom.hidden, false);
	assert.equal(custom.value, '321');
});

test('top-menu navigation uses its actual height and marks the visible section', () => {
	const { manager, document, context } = managerSetup();
	manager.openSettings();
	context.matchMedia = () => ({ matches: true });
	const navigation = document.querySelector('.tm-settings-nav');
	navigation.getBoundingClientRect = () => ({ height: 164 });
	const sections = document.querySelectorAll('.tm-settings-list > .tm-setting-group');
	sections.forEach((section: any, index: number) => { section.getBoundingClientRect = () => ({ top: index < 3 ? 50 : index === 3 ? 276 : 1000 }); });
	const button = navigation.querySelectorAll('button').find((item: any) => item.dataset.section === 'pairing');
	button.click();
	const pairing = document.querySelector('#tm-settings-pairing');
	assert.equal(pairing.style.scrollMarginTop, '176px');
	const scrollContent = document.querySelector('.tm-content');
	scrollContent.getBoundingClientRect = () => ({ top: 100 });
	scrollContent.dispatchEvent({ type: 'scroll' });
	assert.equal(button.getAttribute('aria-current'), 'location');
	assert.equal(document.activeElement, pairing);
	scrollContent.scrollHeight = 1000;
	scrollContent.clientHeight = 500;
	scrollContent.scrollTop = 500;
	scrollContent.dispatchEvent({ type: 'scroll' });
	const reset = navigation.querySelectorAll('button').find((item: any) => item.dataset.section === 'reset');
	assert.equal(reset.getAttribute('aria-current'), 'location');
});

function setupRefreshBatch(count: number) {
	const fixture = setup();
	const { storage, pairs, service } = fixture;
	const records = Array.from({ length: count }, (_: unknown, i: number) => storedPair('@user' + i, UCID + i));
	storage.setAll(records.flatMap(pair => [{ type: 'handle', value: pair.handle }, { type: 'id', value: pair.ucid }]));
	pairs.replacePairs([], records);
	pairs.refreshFromStorage();
	service.resolveUcidToHandle = async (ucid: string) => ({ ucid, handle: records.find(pair => pair.ucid === ucid)!.handle, source: 'fixture' });
	return { ...fixture, records, handles: records.map(pair => pair.handle) };
}

test('unchanged refreshes persist eight at a time with a final partial batch', async () => {
	const { context, service, gmStore, pairs, handles } = setupRefreshBatch(17);
	const sizes: number[] = [];
	const writes: string[] = [];
	const refresh = pairs.refreshVerifiedPairs.bind(pairs);
	pairs.refreshVerifiedPairs = (items: any[], guard: () => boolean) => {
		sizes.push(items.length);
		return refresh(items, guard);
	};
	context.GM_setValue = (key: string, value: unknown) => { writes.push(key); gmStore.set(key, value); };
	const stats = await service.updatePairsForHandles(handles);
	assert.equal(stats.refreshed, 17);
	assert.deepEqual(sizes, [8, 8, 1]);
	assert.deepEqual(writes, Array(4).fill('pair_meta_v1'));
	assert.ok(handles.every(handle => pairs.getPair(handle).verifiedAt > 1000));
});

test('a concurrent pair write survives a buffered refresh conflict', async () => {
	const { context, service, pairs, gmStore, handles } = setupRefreshBatch(2);
	const peer = setup({
		gmGetValue: (key: string, fallback: unknown) => gmStore.has(key) ? gmStore.get(key) : fallback,
		gmSetValue: (key: string, value: unknown) => gmStore.set(key, value)
	});
	const refresh = pairs.refreshVerifiedPairs.bind(pairs);
	pairs.refreshVerifiedPairs = (items: any[], guard: () => boolean) => {
		assert.ok(peer.pairs.upsertPair(storedPair('@peer', OTHER_UCID)).ok);
		return refresh(items, guard);
	};
	const stats = await service.updatePairsForHandles(handles);
	assert.equal(stats.refreshed, 0);
	assert.equal(stats.persistenceFailures, 2);
	const persisted = context.GM_getValue('pair_meta_v1').pairs;
	assert.ok(persisted.some((pair: any) => pair.handle === '@peer'));
	assert.ok(persisted.every((pair: any) => pair.verifiedAt === 1000));
});

test('buffered refresh validates rule revisions and drops cancelled results', async () => {
	for (const cancel of [true, false]) {
		const { service, storage, pairs, handles, records, settings } = setupRefreshBatch(2);
		settings.setLowPerformanceMode(true);
		const controller = new AbortController();
		service.resolveUcidToHandle = async (ucid: string) => {
			const handle = records.find(pair => pair.ucid === ucid)!.handle;
			if (handle === handles[1]) {
				if (cancel) controller.abort();
				else {
					storage.remove({ type: 'handle', value: handles[0] });
					storage.addHandle(handles[0]);
				}
			}
			return { handle, ucid, source: 'fixture' };
		};
		const stats = await service.updatePairsForHandles(handles, { signal: controller.signal });
		assert.equal(stats.refreshed, cancel ? 0 : 1);
		assert.equal(stats.skipped, 1);
		assert.equal(pairs.getPair(handles[0]).verifiedAt, 1000);
	}
});

test('refresh updates the exact stored spelling when case variants share a comparison key', async () => {
	const { settings, pairs, service, storage } = setup();
	settings.setHandleCaseSensitive(true);
	const records = [storedPair('@Mixed', UCID), storedPair('@mixed', OTHER_UCID)];
	storage.setAll(records.flatMap(pair => [{ type: 'handle', value: pair.handle }, { type: 'id', value: pair.ucid }]));
	pairs.replacePairs([], records);
	settings.setHandleCaseSensitive(false);
	service.resolveUcidToHandle = async () => ({ ucid: UCID, handle: '@Mixed', source: 'fixture' });
	assert.equal((await service.updatePairsForHandles(['@Mixed'])).refreshed, 1);
	const updated = pairs.allStoredPairs();
	assert.ok(updated.find((pair: any) => pair.handle === '@Mixed').verifiedAt > 1000);
	assert.equal(updated.find((pair: any) => pair.handle === '@mixed').verifiedAt, 1000);
});

test('page and API lookups verify unchanged pairs and journal repairs and spelling changes', async () => {
	for (const method of ['page', 'api']) {
		const { storage, pairs, service, settings, context, apiConfig } = setup();
		settings.setPairLookupMethod('create', method);
		settings.setPairLookupMethod('update', method);
		apiConfig.setApiKey('fixture');
		let spelling = '@alpha';
		context.fetch = async () => ({
			ok: true,
			text: async () => channelPage(UCID, spelling),
			json: async () => ({ items: [{ id: UCID, snippet: { customUrl: spelling } }] })
		});
		storage.addHandle(spelling);
		assert.equal((await service.createPairsForHandles([spelling])).created, 1);
		assert.equal((await service.updatePairsForHandles([spelling])).refreshed, 1);
		storage.remove({ type: 'id', value: UCID });
		assert.equal((await service.updatePairsForHandles([spelling])).addedIds, 1);
		spelling = '@Alpha';
		assert.equal((await service.updatePairsForHandles(['@alpha'])).refreshed, 1);
		assert.equal(pairs.allStoredPairs()[0].handle, spelling);
		assert.ok(storage.getHandleRuleRevision(spelling));
	}
});
