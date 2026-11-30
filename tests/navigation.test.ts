import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';

test('repeated userscript injection keeps one style and one pending boot', () => {
	const { context, document, getPendingAnimationFrameCount, rerunUserscript } = loadUserscript({
		deferAnimationFrames: true,
		skipBootstrap: false
	});

	assert.equal(getPendingAnimationFrameCount(), 1);
	assert.equal(document.querySelectorAll('#yt-comment-blocker-styles').length, 1);
	rerunUserscript();

	assert.equal(getPendingAnimationFrameCount(), 1);
	assert.equal(document.querySelectorAll('#yt-comment-blocker-styles').length, 1);
	assert.equal(context.__ytCommentBlockerBootStateV1, 'pending');
});

test('consecutive toasts reuse one live region', () => {
	const { api, document } = loadUserscript();

	api.Toast.show('first', 0);
	api.Toast.show('second', 0);

	assert.equal(document.querySelectorAll('.tm-toast').length, 1);
	assert.equal(document.querySelector('.tm-toast').textContent, 'second');
});

test('page-key changes reset transient comment observation state', () => {
	const { api } = loadUserscript();
	let resetCalls = 0;
	let watchCalls = 0;
	let bannerCalls = 0;
	const app = Object.create(api.App.prototype);
	Object.assign(app, {
		_pageKey: 'watch:old-video',
		_hostObserverRoot: { id: 'old-root' },
		hider: { resetTransientState: () => { resetCalls += 1; } },
		_getPageMode: () => 'watch',
		_getPageKey: () => 'watch:new-video',
		_findCommentsHost: (): null => null,
		_getPageRoot: () => ({ id: 'watch-root' }),
		_watchForCommentsHost: () => { watchCalls += 1; },
		_disconnectCommentObserver: () => {},
		_disconnectHostObserver: () => {},
		_syncPairBanner: () => { bannerCalls += 1; }
	});

	app._syncPageState();

	assert.equal(resetCalls, 1);
	assert.equal(app._hostObserverRoot, null);
	assert.equal(watchCalls, 1);
	assert.equal(bannerCalls, 1);
});

test('comment host discovery switches between videos and replacement page roots', () => {
	const { api, document, flushAnimationFrames } = loadUserscript({ deferAnimationFrames: true });
	let pageKey = 'watch:old';
	let pageRoot = document.createElement('ytd-watch-flexy');
	const app = Object.create(api.App.prototype);
	Object.assign(app, {
		_hostObserver: null,
		hider: { resetTransientState: () => {}, resetObservation: () => {} },
		_getPageMode: () => 'watch',
		_getPageKey: () => pageKey,
		_findCommentsHost: () => null,
		_getPageRoot: () => pageRoot,
		_recordDiagnostic: () => {},
		_syncPairBanner: () => {}
	});

	app._syncPageState();
	const first = app._hostObserver;
	first.trigger();

	pageKey = 'watch:new';
	app._syncPageState();
	const second = app._hostObserver;
	assert.ok(second !== first);
	flushAnimationFrames();
	assert.equal(app._hostLookupAttempts, 0);
	assert.equal(app._hostObserver, second);

	pageRoot = document.createElement('ytd-watch-flexy');
	app._syncPageState();
	const third = app._hostObserver;
	assert.ok(third !== second);
	assert.equal(third.observeCalls[0].target, pageRoot);
	app._syncPageState();
	assert.equal(app._hostObserver, third);
});

test('unsupported pages disconnect comment observers', () => {
	const { api } = loadUserscript();
	let hostDisconnects = 0;
	let commentDisconnects = 0;
	const app = Object.create(api.App.prototype);
	Object.assign(app, {
		_pageKey: 'watch:anything',
		hider: { resetTransientState: () => {} },
		_getPageMode: () => 'unsupported',
		_getPageKey: () => 'unsupported:/feed/history',
		_disconnectHostObserver: () => { hostDisconnects += 1; },
		_disconnectCommentObserver: () => { commentDisconnects += 1; },
		_syncPairBanner: () => {}
	});

	app._syncPageState();

	assert.equal(hostDisconnects, 1);
	assert.equal(commentDisconnects, 1);
});

test('page diagnostics record only mode and selector reason', () => {
	const { api } = loadUserscript();
	const app = Object.create(api.App.prototype);
	app.hider = { _metrics: {} };
	app.logger = { debug: () => {} };
	app._getPageMode = () => 'watch';
	app._recordDiagnostic('comments-host-missing');
	assert.equal(app.hider._metrics.diagnosticCounts['comments-host-missing'], 1);
	assert.equal(app.hider._metrics.lastDiagnostic, 'watch:comments-host-missing');
});

test('comment host lookup never observes body and stops after bounded retries', () => {
	const { api, document } = loadUserscript();
	const app = Object.create(api.App.prototype);
	Object.assign(app, {
		_hostObserver: null,
		_hostLookupAttempts: 0,
		_getPageMode: () => 'watch',
		_findCommentsHost: () => null,
		_attachCommentsHost: () => {}
	});

	assert.equal(app._getPageRoot('watch'), null);
	const root = document.createElement('ytd-watch-flexy');
	document.body.appendChild(root);
	assert.equal(app._getPageRoot('watch'), root);

	app._watchForCommentsHost('watch', root);
	assert.equal(app._hostObserver.observeCalls[0].target, root);
	for (let index = 0; index < 21; index += 1) app._hostObserver?.trigger();
	assert.equal(app._hostObserver, null);
	assert.equal(app._hostLookupAttempts, 21);
});

test('a replacement page root can be watched after the previous search times out', () => {
	const { api, document } = loadUserscript();
	const app = Object.create(api.App.prototype);
	const original = document.createElement('ytd-watch-flexy');
	const replacement = document.createElement('ytd-watch-flexy');
	Object.assign(app, {
		_hostLookupAttempts: 0,
		_getPageMode: () => 'watch',
		_findCommentsHost: () => null,
		_recordDiagnostic: () => {}
	});

	app._watchForCommentsHost('watch', original);
	for (let i = 0; i < 21; i++) app._hostObserver.trigger();
	assert.equal(app._hostObserver, null);
	app._watchForCommentsHost('watch', original);
	assert.equal(app._hostObserver, null);
	app._watchForCommentsHost('watch', replacement);
	const next = app._hostObserver;
	next.trigger();
	assert.equal(app._hostObserver, next);
	assert.equal(app._hostLookupAttempts, 1);
});

test('Shorts comment host uses only the active renderer panel', () => {
	const { api, document } = loadUserscript({ url: 'https://www.youtube.com/shorts/one' });
	const app = Object.create(api.App.prototype);
	const shorts = document.createElement('ytd-shorts');
	const active = document.createElement('ytd-reel-video-renderer');
	active.setAttribute('is-active', '');
	const panel = document.createElement('div');
	const first = document.createElement('ytd-comment-renderer');
	first.isConnected = true;
	panel.appendChild(first);
	active.appendChild(panel);
	shorts.appendChild(active);
	document.body.appendChild(shorts);

	assert.equal(app._findShortsCommentsHost(), panel);

	const sibling = document.createElement('ytd-comment-renderer');
	sibling.isConnected = true;
	panel.appendChild(sibling);
	assert.equal(app._findShortsCommentsHost(), panel);

	panel.removeChild(first);
	first.isConnected = false;
	assert.equal(app._findShortsCommentsHost(), panel);

	panel.removeChild(sibling);
	sibling.isConnected = false;
	assert.equal(app._findShortsCommentsHost(), null);
});

test('Shorts host switches with active renderer without observing the feed', () => {
	const { api, document } = loadUserscript({ url: 'https://www.youtube.com/shorts/one' });
	const app = Object.create(api.App.prototype);
	const feed = document.createElement('ytd-shorts');
	const firstRenderer = document.createElement('ytd-reel-video-renderer');
	const firstPanel = document.createElement('div');
	const firstComment = document.createElement('ytd-comment-renderer');
	firstComment.isConnected = true;
	firstPanel.appendChild(firstComment);
	firstRenderer.appendChild(firstPanel);
	const secondRenderer = document.createElement('ytd-reel-video-renderer');
	const secondPanel = document.createElement('div');
	const secondComment = document.createElement('ytd-comment-renderer');
	secondComment.isConnected = true;
	secondPanel.appendChild(secondComment);
	secondRenderer.appendChild(secondPanel);
	firstRenderer.setAttribute('is-active', '');
	feed.append(firstRenderer, secondRenderer);
	document.body.appendChild(feed);

	assert.equal(app._findShortsCommentsHost(), firstPanel);
	assert.equal(app._getPageRoot('shorts'), firstRenderer);
	firstRenderer.attributes.delete('is-active');
	secondRenderer.setAttribute('is-active', '');
	assert.equal(app._findShortsCommentsHost(), secondPanel);
	assert.equal(app._getPageRoot('shorts'), secondRenderer);
});

test('Shorts panel observer processes sibling additions and removals incrementally', () => {
	const { api, document } = loadUserscript({ url: 'https://www.youtube.com/shorts/one' });
	const app = Object.create(api.App.prototype);
	const panel = document.createElement('div');
	const existing = document.createElement('ytd-comment-renderer');
	panel.appendChild(existing);
	document.body.appendChild(panel);
	let refreshRoots: any[] = [];
	let removedRoots: any[] = [];
	Object.assign(app, {
		_hostObserver: null,
		_commentObserver: null,
		_commentsHost: null,
		hider: {
			resetObservation: () => {},
			refreshScheduled: () => {},
			noteMutationBatch: () => {},
			refreshNodes: (roots: Set<any>) => { refreshRoots = Array.from(roots); },
			unobserveNodes: (roots: Set<any>) => { removedRoots = Array.from(roots); }
		}
	});
	app._hostObserverRoot = document.createElement('div');
	app._attachCommentsHost(panel);
	assert.equal(app._hostObserverRoot, null);
	assert.equal(app._commentObserver.observeCalls[0].target, panel);
	const sibling = document.createElement('ytd-comment-renderer');
	app._commentObserver.trigger([{ target: panel, addedNodes: [sibling], removedNodes: [existing] }]);
	assert.ok(refreshRoots.includes(sibling));
	assert.ok(removedRoots.includes(existing));
});

test('comment mutation callbacks coalesce into one animation-frame refresh', () => {
	const { api, document, flushAnimationFrames } = loadUserscript({ deferAnimationFrames: true });
	const app = Object.create(api.App.prototype);
	const host = document.createElement('div');
	document.body.appendChild(host);
	const refreshed: any[] = [];
	let batches = 0;
	Object.assign(app, {
		_hostObserver: null, _commentObserver: null, _commentsHost: null,
		_commentMutationFrame: null, _pendingMutationRoots: new Set(), _pendingRemovedRoots: new Set(),
		hider: {
			resetObservation: () => {}, refreshScheduled: () => {}, unobserveNodes: () => {},
			noteMutationBatch: () => { batches += 1; },
			refreshNodes: (roots: Set<any>) => refreshed.push(...roots)
		}
	});
	app._attachCommentsHost(host);
	const first = document.createElement('ytd-comment-renderer');
	const second = document.createElement('ytd-comment-renderer');
	app._commentObserver.trigger([{ target: host, addedNodes: [first], removedNodes: [] }]);
	app._commentObserver.trigger([{ target: host, addedNodes: [second], removedNodes: [] }]);
	assert.equal(refreshed.length, 0);
	flushAnimationFrames();
	assert.equal(batches, 1);
	assert.deepEqual(refreshed, [first, second]);
});

test('comment identity mutations refresh only their comment root', () => {
	const { api, document } = loadUserscript();
	const app = Object.create(api.App.prototype);
	const host = document.createElement('div');
	const comment = document.createElement('ytd-comment-renderer');
	const author = document.createElement('a');
	const body = document.createElement('div');
	const text = document.createTextNode('before');
	body.appendChild(text);
	comment.append(author, body);
	host.appendChild(comment);
	document.body.appendChild(host);
	let refreshed: any[] = [];
	Object.assign(app, {
		_hostObserver: null,
		_commentObserver: null,
		_commentsHost: null,
		hider: {
			resetObservation: () => {}, refreshScheduled: () => {}, noteMutationBatch: () => {}, unobserveNodes: () => {},
			refreshNodes: (roots: Set<any>) => { refreshed = Array.from(roots); }
		}
	});
	app._attachCommentsHost(host);
	assert.deepEqual(Array.from(app._commentObserver.observeCalls[0].options.attributeFilter), ['href', 'data-channel-id', 'channel-id']);
	for (const record of [
		{ type: 'attributes', target: author, attributeName: 'href' },
		{ type: 'attributes', target: author, attributeName: 'data-channel-id' },
		{ type: 'attributes', target: author, attributeName: 'channel-id' },
		{ type: 'characterData', target: text }
	]) {
		refreshed.length = 0;
		app._commentObserver.trigger([record]);
		assert.deepEqual(refreshed, [comment]);
	}
});

test('page-data and history navigation events schedule page-key synchronization', () => {
	const { api, context, document } = loadUserscript();
	let schedules = 0;
	const app = Object.create(api.App.prototype);
	app._schedulePageSync = () => { schedules += 1; };
	app._bindNavigationEvents();

	document.dispatchEvent({ type: 'yt-page-data-updated' });
	context.history.pushState({}, '', '/watch?v=other');
	context.history.replaceState({}, '', '/shorts/next');

	assert.equal(schedules, 3);
});

test('cross-tab listeners ignore local value changes', () => {
	const { api, context } = loadUserscript();
	const listeners = new Map<string, (...args: any[]) => void>();
	context.GM_addValueChangeListener = (key: string, listener: (...args: any[]) => void) => {
		listeners.set(key, listener);
	};
	let refreshes = 0;
	const app = Object.assign(Object.create(api.App.prototype), {
		storage: { mergeRemote: () => { throw new Error('unexpected block-list sync'); } },
		pairStore: { setAllLocal: () => { throw new Error('unexpected pair sync'); } },
		apiConfig: { setAllLocal: () => { throw new Error('unexpected API config sync'); } },
		settings: { setAllLocal: () => { throw new Error('unexpected settings sync'); } },
		refreshAfterStorageChange: () => { refreshes += 1; },
		refreshLanguageUi: () => { throw new Error('unexpected language sync'); }
	});

	app._syncAcrossTabs();

	assert.deepEqual(Array.from(listeners.keys()), [
		'blocked_v2',
		'blocked_v3',
		'pair_meta_v1',
		'youtube_data_api_v3_config',
		'app_settings_v1',
		'lang'
	]);
	for (const [key, listener] of listeners) listener(key, null, {}, false);
	assert.equal(refreshes, 0);
});

test('cross-tab listeners apply remote state before refreshing UI', () => {
	const { api, context } = loadUserscript();
	const listeners = new Map<string, (...args: any[]) => void>();
	context.GM_addValueChangeListener = (key: string, listener: (...args: any[]) => void) => {
		listeners.set(key, listener);
	};
	const calls: string[] = [];
	let pairMerges = 0;
	const app = Object.assign(Object.create(api.App.prototype), {
		storage: { mergeRemote: () => { calls.push('blocked:@remote'); return true; }, getReadStatus: () => ({ ok: true }), hasPendingProjection: () => false },
		pairStore: { mergeRemote: (value: any) => { calls.push(`pairs:${value.pairs[0].handle}`); pairMerges += 1; return pairMerges === 1; } },
		apiConfig: { setAllLocal: (value: any) => { calls.push(`api:${value.apiKey}`); } },
		settings: { setAllLocal: (value: any) => { calls.push(`settings:${value.dislikeMode}`); } },
		refreshAfterStorageChange: () => { calls.push('refresh'); },
		refreshUiOnly: () => { calls.push('ui'); },
		refreshLanguageUi: () => { calls.push('language'); }
	});

	app._syncAcrossTabs();
	listeners.get('blocked_v2')?.('', null, {
		version: 2,
		items: [{ type: 'handle', value: '@remote' }]
	}, true);
	listeners.get('pair_meta_v1')?.('', null, { pairs: [{ handle: '@remote' }] }, true);
	listeners.get('pair_meta_v1')?.('', null, { pairs: [{ handle: '@remote' }] }, true);
	listeners.get('youtube_data_api_v3_config')?.('', null, { apiKey: 'remote-key' }, true);
	listeners.get('app_settings_v1')?.('', null, { dislikeMode: 'always' }, true);
	listeners.get('lang')?.('', null, 'en', true);

	assert.deepEqual(calls, [
		'blocked:@remote', 'refresh',
		'pairs:@remote', 'refresh', 'pairs:@remote',
		'api:remote-key', 'ui',
		'settings:always', 'refresh',
		'language'
	]);
});

test('imported settings reach another tab through the storage listener', () => {
	const { api, context, gmStore } = loadUserscript();
	const source = new api.AppSettingsStorage();
	const target = new api.AppSettingsStorage();
	const listeners = new Map<string, (...args: any[]) => void>();
	context.GM_addValueChangeListener = (key: string, listener: (...args: any[]) => void) => listeners.set(key, listener);
	let refreshes = 0;
	const app = Object.assign(Object.create(api.App.prototype), {
		settings: target,
		refreshAfterStorageChange: () => { refreshes += 1; }
	});
	app._syncAcrossTabs();
	const imported = { ...source.getState(), dislikeMode: 'always' };
	assert.equal(source.importSettings(imported), 'ok');
	listeners.get('app_settings_v1')?.('app_settings_v1', null, gmStore.get('app_settings_v1'), true);
	assert.equal(target.getDislikeMode(), 'always');
	assert.equal(refreshes, 1);
});

test('UI-only refresh does not rebuild or rescan comments', () => {
	const { api } = loadUserscript();
	const app = Object.assign(Object.create(api.App.prototype), {
		hider: {
			rebuildLookup: () => { throw new Error('unexpected lookup rebuild'); },
			refreshScheduled: () => { throw new Error('unexpected comment scan'); }
		},
		_syncPairBanner: () => { throw new Error('unexpected pair summary'); }
	});
	let refreshes = 0;
	api.Dialog.refreshAll = () => { refreshes += 1; };

	app.refreshUiOnly();

	assert.equal(refreshes, 1);
});
