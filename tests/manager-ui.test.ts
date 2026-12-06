import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';
import { groupPairedRules } from '../src/12a-manager-list.ts';

test('manager search index filters handles and regex labels', () => {
	const { api } = loadUserscript();
	const items = [
		{ type: 'handle', value: '@alpha' },
		{ type: 'handle', value: '@beta' },
		{ type: 'regex', value: '^@promo', flags: 'i' }
	];
	const index = api.buildManagerSearchIndex(items);
	const handleResults = api.searchManagerIndex(index, 'alp');
	const regexResults = api.searchManagerIndex(index, 'prom');

	assert.equal(handleResults.length, 1);
	assert.equal(handleResults[0].type, 'handle');
	assert.equal(handleResults[0].value, '@alpha');
	assert.equal(regexResults.length, 1);
	assert.equal(regexResults[0].type, 'regex');
	assert.equal(regexResults[0].value, '^@promo');
	assert.equal(regexResults[0].flags, 'i');
});

test('pair result details preserve collapsed state across rerender', () => {
	const { api, document } = loadUserscript();
	const manager = new api.BlockListManager({});
	const container = document.createElement('div');
	const stats = {
		items: [{ handle: '@alpha', outcome: 'created', ucid: 'UC1234567890' }]
	};

	manager._renderPairResultList(container, stats);
	const firstDetails = container.querySelector('details');
	assert.equal(firstDetails.open, true);

	firstDetails.open = false;
	manager._renderPairResultList(container, stats);

	assert.equal(container.querySelector('details').open, false);
});

test('pair result pagination explains a single page and navigates multiple pages', () => {
	const { api, document } = loadUserscript();
	const manager = new api.BlockListManager({ settings: { isLowPerformanceMode: () => true } });
	const container = document.createElement('div');
	const stats = { items: Array.from({ length: 125 }, (_: unknown, index: number) => ({ handle: `@user${index}`, outcome: index < 2 ? 'failed' : 'created' })) };
	manager._renderPairResultList(container, stats);
	assert.equal(container.querySelector('[data-action="previous-page"]').disabled, true);
	container.querySelector('[data-action="next-page"]').click();
	assert.match(container.querySelector('.tm-result-list').textContent, /@user50/);
	container.querySelector('[data-action="next-page"]').click();
	assert.equal(container.querySelector('.tm-result-list').children.length, 25);
	assert.equal(container.querySelector('[data-action="next-page"]').disabled, true);
	container.querySelector('[data-action="previous-page"]').click();
	assert.match(container.querySelector('.tm-result-list').textContent, /@user50/);
	const filter = container.querySelector('select');
	filter.value = 'failed';
	filter.dispatchEvent({ type: 'change' });
	assert.equal(container.querySelector('.tm-result-list').children.length, 2);
	assert.equal(container.querySelector('[data-action="previous-page"]').disabled, true);
	assert.equal(container.querySelector('[data-action="next-page"]').disabled, true);
	assert.ok(container.querySelector('.tm-pagination').textContent.includes(api.t('pageSingleHelp')));
});

test('pair results label attempted lookup directions without guessing old results', () => {
	const { api, document, setLang } = loadUserscript();
	const manager = new api.BlockListManager({});
	const container = document.createElement('div');
	const stats = { items: [
		{ handle: '@created', outcome: 'created', direction: 'handle-to-ucid' },
		{ handle: '@failed', outcome: 'failed', direction: 'ucid-to-handle' },
		{ handle: '@legacy', outcome: 'failed' }
	] };
	for (const language of ['ko', 'en']) {
		setLang(language);
		manager._renderPairResultList(container, stats);
		const rows = container.querySelector('.tm-result-list').children;
		assert.ok(rows[0].textContent.includes(api.t('pairDirectionCreate')));
		assert.ok(rows[1].textContent.includes(api.t('pairDirectionUpdate')));
		assert.equal(rows[2].children.length, 1);
	}
});

test('pair result helpers filter, sort, and extract failed handles', () => {
	const { api } = loadUserscript();
	const manager = new api.BlockListManager({});
	const stats = {
		items: [
			{ handle: '@beta', outcome: 'updated' },
			{ handle: '@alpha', outcome: 'failed' },
			{ handle: '@gamma', outcome: 'failed' }
		]
	};

	const failedByHandle = manager._getPairResultItems(stats, { filter: 'failed', sort: 'handle' });

	assert.deepEqual(failedByHandle.map((item: any) => item.handle), ['@alpha', '@gamma']);
	assert.deepEqual(manager._getFailedPairHandles(stats), ['@alpha', '@gamma']);
});

test('dialog refresh reruns translated labels after language change', async () => {
	const { api, setLang } = loadUserscript();
	let refreshContext: any = null;
	const body = api.Dialog.show({
		title: '',
		body: '',
		buttons: [{ label: '', value: false, primary: true }],
		onRefresh: (ctx: any) => {
			refreshContext = ctx;
			ctx.setTitle(api.t('close'));
			ctx.buttons[0].textContent = api.t('close');
		}
	});

	assert.equal(refreshContext?.header.textContent, '닫기');
	setLang('en');
	api.Dialog.refreshAll();
	assert.equal(refreshContext?.header.textContent, 'Close');
	assert.equal(refreshContext?.buttons[0].textContent, 'Close');

	refreshContext?.buttons[0].click();
	await body;
});

test('nested dialogs route keyboard input to the top dialog and restore focus', async () => {
	const { api, document } = loadUserscript();
	const opener = document.createElement('button');
	document.body.appendChild(opener);
	opener.focus();
	const outer = api.Dialog.show({ title: 'Outer', buttons: [{ label: 'Confirm', value: 'outer', primary: true }] });
	const outerButton = document.querySelector('.tm-dialog button');
	const inner = api.Dialog.show({ title: 'Inner', buttons: [{ label: 'Confirm', value: 'inner', primary: true }] });
	assert.equal(document._listeners.get('keydown').size, 1);

	const escape: any = { type: 'keydown', key: 'Escape', preventDefault() { this.defaultPrevented = true; } };
	document.dispatchEvent(escape);
	assert.equal(escape.defaultPrevented, true);
	assert.equal(document.querySelectorAll('.tm-dialog').length, 1);
	assert.equal(document.activeElement, outerButton);
	assert.equal(await inner, false);

	const enter: any = { type: 'keydown', key: 'Enter', target: document, preventDefault() { this.defaultPrevented = true; } };
	document.dispatchEvent(enter);
	assert.equal(enter.defaultPrevented, true);
	assert.equal(await outer, 'outer');
	assert.equal(document.activeElement, opener);
	assert.equal(document._listeners.get('keydown').size, 0);
});

test('i18n dictionaries provide Korean and English labels', () => {
	const { api, setLang } = loadUserscript();

	assert.equal(api.t('close'), '닫기');
	assert.equal(api.t('resetFilters'), '필터 초기화');
	assert.equal(api.t('loggingOutputTitle'), '출력 대상');
	setLang('en');
	assert.equal(api.t('close'), 'Close');
	assert.equal(api.t('resetFilters'), 'Reset filters');
	assert.equal(api.t('loggingOutputTitle'), 'Output destinations');
});

test('manager list cache controller invalidates selection and row caches', () => {
	const { api } = loadUserscript();
	const state = api.createManagerListController({}, new Set(['handle-only']));
	state.rowRefs.set('h:@old', { checkbox: {} });
	state.regexMatchCache.set('regex', {});
	let persisted = 0;
	const controller = api.createManagerListCacheController(state, () => { persisted += 1; }, () => [{ type: 'handle', value: '@valid' }]);
	assert.equal(controller.setSelectionValue('h:@valid', true), true);
	assert.equal(persisted, 1);
	controller.pruneSelection(new Map([['h:@valid', { type: 'handle', value: '@valid' }]]));
	assert.equal(state.selection.has('h:@valid'), true);
	controller.invalidate({ clearRegex: true });
	assert.equal(state.rowRefs.size, 0);
	assert.equal(state.regexMatchCache.size, 0);
	controller.pruneSelection(new Map());
	assert.equal(state.selection.size, 0);
	assert.equal(persisted, 2);
});

test('manager list row renderer preserves selection and pair metadata', () => {
	const { api, document } = loadUserscript();
	const state = api.createManagerListController({}, new Set());
	const item = { type: 'handle', value: '@alpha' };
	const row = api.renderManagerListRows([item], {
		state,
		viewState: { blockedIds: new Set() },
		pageSize: 100,
		pairBusy: false,
		isBusy: () => false,
		getPairStatus: () => ({ code: 'paired', pair: { ucid: 'UC1234567890', source: 'manual' } }),
		formatDate: () => '2026-01-01',
		makeBadge: (code: string) => Object.assign(document.createElement('span'), { textContent: code }),
		createMetaLine: (text: string) => Object.assign(document.createElement('span'), { textContent: text }),
		showToast: () => {},
		getRegexMatchState: () => ({ matchCount: 0, matches: [] }),
		computeViewState: () => ({ blockedIds: new Set() }),
		setSelectionValue: (key: string, selected: boolean) => {
			if (selected) state.selection.add(key);
			else state.selection.delete(key);
			return true;
		},
		markSelectionChanged: () => {},
		syncVisibleSelection: () => {},
		syncActionState: () => {},
		removeItem: () => true,
		renderAll: () => {}
	});
	assert.equal(row.length, 1);
	assert.match(row[0].textContent, /@alpha/);
	assert.match(row[0].textContent, /UC1234567890/);
	const checkbox = row[0].querySelector('.tm-item-check') as HTMLInputElement;
	checkbox.checked = true;
	checkbox.dispatchEvent({ type: 'change' } as any);
	assert.equal(state.selection.has('h:@alpha'), true);
});

test('manager list row renderer selects regex matches and reports feedback', () => {
	const { api, document } = loadUserscript();
	const state = api.createManagerListController({}, new Set());
	const match = { type: 'handle', value: '@alpha' };
	let feedback = '';
	const rows = api.renderManagerListRows([{ type: 'regex', value: '^@a' }], {
		state,
		viewState: { blockedIds: new Set() },
		pageSize: 100,
		pairBusy: false,
		isBusy: () => false,
		getPairStatus: () => ({ code: 'unpaired', pair: null }),
		formatDate: () => null,
		makeBadge: (code: string) => Object.assign(document.createElement('span'), { textContent: code }),
		createMetaLine: (text: string) => Object.assign(document.createElement('span'), { textContent: text }),
		showToast: (message: string) => { feedback = message; },
		getRegexMatchState: () => ({ matchCount: 1, matches: [match] }),
		computeViewState: () => ({ blockedIds: new Set() }),
		setSelectionValue: () => true,
		markSelectionChanged: () => {},
		syncVisibleSelection: () => {},
		syncActionState: () => {},
		removeItem: () => true,
		renderAll: () => {}
	});
	const selectMatches = rows[0].querySelectorAll('button').find((button: any) => button.textContent === '매칭 handle 선택');
	selectMatches.click();
	assert.equal(state.selection.has('h:@alpha'), true);
	assert.equal(feedback, '1개 handle을 선택했습니다');
});

test('pair result rendering keeps manager wrapper overrides', () => {
	const { api, document } = loadUserscript();
	const manager = new api.BlockListManager({});
	manager._getPairOutcomeLabel = () => 'Overridden outcome';
	manager._getPairResultItems = () => [{ outcome: 'created', handle: '@wrapped', ucid: 'UC1234567890' }];
	manager._getFailedPairHandles = () => ['@wrapped-failed'];
	manager._createMetaLine = (text: string) => Object.assign(document.createElement('div'), { textContent: `Overridden meta: ${text}` });
	const container = document.createElement('div');
	manager._renderPairResultList(container, { items: [{ outcome: 'created', handle: '@ignored' }] });
	assert.match(container.textContent, /Overridden outcome/);
	assert.match(container.textContent, /@wrapped/);
	assert.match(container.textContent, /Overridden meta/);
	assert.equal((container.querySelector('.tm-inline-actions button') as any)?.disabled, false);
});

test('settings dialog updates auto-dislike mode', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();
	const select = document.querySelectorAll('select').find((item: any) => item.dataset.setting === 'dislike-mode');
	select.value = 'always';
	select.dispatchEvent({ type: 'change' });

	assert.equal(settings.getDislikeMode(), 'always');
});

test('settings dialog groups related controls', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();
	const titles = document.querySelectorAll('.tm-setting-group h4').map((node: any) => node.textContent);

	assert.deepEqual(titles, ['매칭', '댓글 표시', '키워드 자동 처리', '페어링', 'YouTube Data API v3', '표시 / 테마', '로그 / 진단', '설정 초기화']);
	assert.ok(document.querySelector('.tm-setting-group-matching'));
	assert.equal(document.querySelectorAll('.tm-setting-group-matching').length, 1);
	assert.match(document.querySelector('.tm-settings-panel').textContent, /키워드 매칭과 선택한 모든 동작을 한 번에 켜거나 끕니다/);
	assert.match(document.querySelector('.tm-settings-panel').textContent, /차단 및 키워드 자동 처리 열기/);
});

test('logging settings show grouped status, preview, and test output controls', async () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	settings.setLogging({ fileEnabled: true, consoleEnabled: false, level: 'info' });
	const logger = new api.Logger(settings);
	logger.info('existing');
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		logger,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();
	assert.deepEqual(
		document.querySelectorAll('.tm-logging-subgroup h5').map((node: any) => node.textContent),
		['출력 대상', '기록 상세도', '콘솔 표시 형식', '저장 로그 관리', 'Debug / Dev']
	);
	assert.match(document.querySelector('.tm-log-preview').textContent, /^\[YTCB\] Test log output$/);
	assert.match(document.querySelector('.tm-settings-panel').textContent, /1\/500개 저장/);
	const testButton = document.querySelectorAll('button').find((button: any) => button.textContent === '테스트 로그 출력');
	assert.equal(testButton.disabled, false);
	testButton.click();
	assert.match(document.querySelector('.tm-settings-panel').textContent, /2\/500개 저장/);
	const clearButton = document.querySelectorAll('button').find((button: any) => button.textContent === '저장 로그 지우기');
	clearButton.click();
	const dialogs = document.querySelectorAll('.tm-dialog');
	const confirmButtons = dialogs.at(-1).querySelectorAll('button');
	assert.ok(confirmButtons[1].className.includes('danger'));
	confirmButtons[1].click();
	await Promise.resolve();
	assert.match(document.querySelector('.tm-settings-panel').textContent, /저장된 로그 없음/);
	assert.equal(document.querySelectorAll('button').find((button: any) => button.textContent === '로그 파일 다운로드').disabled, true);
});

test('live log updates preserve draft settings and do not refresh unrelated dialogs', async () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	settings.setLogging({ fileEnabled: true, consoleEnabled: false, level: 'info' });
	const logger = new api.Logger(settings);
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		logger,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();
	const prefixInput = document.querySelectorAll('input').find((item: any) => item.dataset.setting === 'console-log-prefix');
	prefixInput.value = '[UNSAVED]';
	let unrelatedRefreshes = 0;
	api.Dialog.show({
		title: 'Unrelated',
		body: 'Unrelated',
		buttons: [{ label: 'Close', value: false }],
		onRefresh: () => { unrelatedRefreshes += 1; }
	});

	logger.info('live update');
	assert.equal(prefixInput.value, '[UNSAVED]');
	assert.match(document.querySelector('.tm-settings-panel').textContent, /1\/500개 저장/);
	assert.equal(unrelatedRefreshes, 1);
	assert.equal(logger._changeListeners.size, 1);

	api.Dialog.closeAll();
	await Promise.resolve();
	assert.equal(logger._changeListeners.size, 0);
});

test('comment menu item is idempotent and refreshes its blocked state', () => {
	const { api, context, document } = loadUserscript();
	context.addEventListener = () => {};
	const blocked = new Set<string>();
	const enhancer = new api.MenuEnhancer({
		hasHandleRule: (handle: string) => blocked.has(handle),
		storage: {}
	});
	const menu = document.createElement('tp-yt-paper-listbox');

	enhancer._addItem(menu, '@alpha');
	enhancer._addItem(menu, '@alpha');
	assert.equal(menu.querySelectorAll('.tm-hide-channel').length, 1);
	assert.equal(menu.querySelector('.tm-hide-channel').children[1].textContent, '이 채널의 댓글 숨김');
	assert.equal(menu.querySelector('.tm-menu-script-mark').textContent, 'CB');

	blocked.add('@alpha');
	enhancer._addItem(menu, '@alpha');
	assert.equal(menu.querySelectorAll('.tm-hide-channel').length, 1);
	assert.equal(menu.querySelector('.tm-hide-channel').children[1].textContent, '이 채널 댓글 숨김 해제');
});

test('menu enhancer finds a reused popup with a delayed menu list', () => {
	const { api, context, document } = loadUserscript();
	context.addEventListener = () => {};
	const enhancer = new api.MenuEnhancer({ hasHandleRule: () => false, storage: {} });
	const popup = document.createElement('ytd-menu-popup-renderer');
	const menu = document.createElement('tp-yt-paper-listbox');
	document.body.appendChild(popup);
	enhancer.lastHandle = '@shorts';
	assert.equal(enhancer._enhanceOpenPopups(), false);

	popup.appendChild(menu);
	assert.equal(enhancer._enhanceOpenPopups(), true);
	assert.equal(menu.querySelector('.tm-hide-channel').getAttribute('data-tm-handle'), '@shorts');
});

test('menu enhancer resolves the handle from a comment menu renderer', () => {
	const { api, context, document } = loadUserscript();
	context.addEventListener = () => {};
	const enhancer = new api.MenuEnhancer({ hasHandleRule: () => false, storage: {} });
	const comment = document.createElement('ytd-comment-thread-renderer');
	const author = document.createElement('a');
	author.id = 'author-text';
	author.setAttribute('href', '/@alpha');
	const menuRenderer = document.createElement('ytd-menu-renderer');
	const button = document.createElement('button');
	menuRenderer.appendChild(button);
	comment.append(author, menuRenderer);
	document.body.appendChild(comment);

	assert.equal(enhancer._captureMenuHandle(button), true);
	assert.equal(enhancer.lastHandle, '@alpha');
});

test('export dialog returns to the list and downloads each format', async () => {
	const { api, document } = loadUserscript();
	const manager = new api.BlockListManager({
		storage: { all: () => [{ type: 'handle', value: '@alpha' }] }
	});
	const downloads: Array<[string, string, string]> = [];
	let openedLists = 0;
	manager._downloadExport = (filename: string, content: string, type: string) => downloads.push([filename, content, type]);
	manager.openList = () => { openedLists += 1; };

	manager.exportList();
	let buttons = document.querySelectorAll('.tm-dialog button');
	assert.deepEqual(buttons.map((button: any) => button.textContent), ['뒤로가기', 'JSON 파일 다운로드', '텍스트 파일 다운로드', '닫기']);
	buttons[1].click();
	await Promise.resolve();
	assert.equal(downloads[0][0], 'youtube-comment-blocker-export.json');
	assert.match(downloads[0][1], /"@alpha"/);

	manager.exportList();
	buttons = document.querySelectorAll('.tm-dialog button');
	buttons[2].click();
	await Promise.resolve();
	assert.deepEqual(downloads[1], ['youtube-comment-blocker-export.txt', '@alpha', 'text/plain']);

	manager.exportList();
	buttons = document.querySelectorAll('.tm-dialog button');
	buttons[0].click();
	await Promise.resolve();
	assert.equal(openedLists, 1);
});

test('logging settings persist independently and retain the configured level', () => {
	const { api, gmStore } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	settings.setLogging({ fileEnabled: true, consoleEnabled: false, level: 'info', retention: 100, consolePrefix: '[TEST]', consoleTimestampEnabled: true, consoleTimeFormat: 'yy-MM-dd HH:mm:ss XXX', consoleTimeZone: 'offset:+09:00' });
	settings.setVerboseLevel(2);
	const logger = new api.Logger(settings);
	logger.debug('ignored');
	logger.info('saved', { source: 'test' });

	assert.equal(settings.getLogging().fileEnabled, true);
	assert.equal(settings.getLogging().consoleEnabled, false);
	assert.equal(settings.getLogging().level, 'info');
	assert.equal(settings.getLogging().retention, 100);
	assert.equal(settings.getLogging().consolePrefix, '[TEST]');
	assert.equal(settings.getVerboseLevel(), 2);
	assert.equal(logger._formatDetail({ first: true, second: false }), '{"first":true}');
	assert.equal(logger._formatConsolePrefix(settings.getLogging(), Date.UTC(2026, 0, 2, 3, 4, 5)), '[TEST] 26-01-02 12:04:05 +09:00');
	assert.equal(settings.setLogging({ consolePrefix: 'bad\nvalue' }), null);
	assert.equal(settings.getLogging().consolePrefix, '[TEST]');
	assert.equal(logger.getEntries().length, 1);
	assert.equal((gmStore.get('yt_comment_blocker_logs_v1') as any).entries.length, 1);
	assert.equal((gmStore.get('yt_comment_blocker_logs_v1') as any).entries[0].message, 'saved');
	logger.clear();
	assert.equal((gmStore.get('yt_comment_blocker_logs_v1') as any).entries.length, 0);
});

test('console debug and test output remain visible without the browser Verbose filter', () => {
	const { api, context } = loadUserscript();
	const calls: any[][] = [];
	context.console = { log: (...args: any[]) => calls.push(args), debug: () => { throw new Error('Hidden browser debug output'); } };
	const settings = new api.AppSettingsStorage();
	const logger = new api.Logger(settings);
	for (const level of ['error', 'warn', 'info', 'debug']) {
		settings.setLogging({ consoleEnabled: true, fileEnabled: true, level });
		assert.equal(logger.testOutput(), true);
		assert.equal(logger.getEntries().at(-1).level, level);
	}
	assert.equal(calls.length, 4);
	settings.setVerboseLevel(5);
	logger.debug('Observer ready', { mode: 'watch', token: 'private' });
	assert.equal(calls.length, 5);
	assert.ok(calls[4].join(' ').includes('[DEBUG] Observer ready'));
	assert.equal(calls[4].join(' ').includes('private'), false);
	settings.setLogging({ level: 'warn' });
	logger.debug('filtered');
	assert.equal(calls.length, 5);
});

test('manager import boundary parses supported formats and reports persistence counts', () => {
	const { api } = loadUserscript();
	assert.equal(JSON.stringify(api.parseManagerImport(JSON.stringify({ handles: ['@alpha', '@beta'] }))), JSON.stringify([
		{ type: 'handle', value: '@alpha' },
		{ type: 'handle', value: '@beta' }
	]));
	assert.equal(JSON.stringify(api.parseManagerImport('/^foo/i\nUC12345678901234567890')), JSON.stringify([
		{ type: 'regex', value: '^foo', flags: 'i' },
		{ type: 'id', value: 'UC12345678901234567890' }
	]));
	assert.throws(() => api.parseManagerImport('{"version":2}'));
	assert.throws(() => api.parseManagerImport('"@quoted"'));
	const items: any[] = [{ type: 'handle', value: '@existing' }];
	const result = api.persistManagerImport({
		all: () => items.slice(),
		setAllResult: (next: any[]) => { items.splice(0, items.length, ...next); return { ok: true, value: items.slice() }; }
	}, [{ type: 'handle', value: '@new' }]);
	assert.equal(result.ok, true);
	assert.equal(result.count, 1);
});

test('logger redacts nested identifiers without leaking circular payloads', () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	settings.setVerboseLevel(5);
	const logger = new api.Logger(settings);
	const payload: any = {
		handle: '@private', nested: { token: 'secret', account: { userId: 'person' }, safe: true },
		items: [{ url: 'https://private.example', visible: 'ok' }]
	};
	payload.circular = payload;
	const detail = logger._formatDetail(payload);
	assert.equal(detail.includes('@private'), false);
	assert.equal(detail.includes('secret'), false);
	assert.equal(detail.includes('private.example'), false);
	assert.equal(detail.includes('person'), false);
	assert.equal(logger._formatDetail({ value: '@private' }).includes('@private'), false);
	assert.equal(logger._formatDetail({ value: 'AIzaSyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6' }).includes('AIza'), false);
	assert.equal(logger._formatDetail({ value: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwcml2YXRlIn0.signature123' }).includes('eyJ'), false);
	assert.equal(logger._formatDetail({ value: 'aB3dEfGhIjKlMnOpQrStUvWxYz012345' }).includes('aB3d'), false);
	assert.equal(logger._formatDetail({ value: 'ordinary diagnostic text' }), '{"value":"ordinary diagnostic text"}');
	assert.equal(logger._formatDetail({ comment: 'ordinary diagnostic text' }), '{}');
	assert.match(detail, /"safe":true/);
	assert.match(detail, /"visible":"ok"/);
	assert.match(detail, /\[Circular\]/);

	settings.setVerboseLevel(4);
	const fields = Object.fromEntries(Array.from({ length: 8 }, (_: unknown, index: number): [string, number] => [`field${index}`, index]));
	assert.equal(Object.keys(JSON.parse(logger._formatDetail(fields))).length, 6);
});

test('console timestamp supports ISO calendar, week, ordinal, basic, and timezone tokens', () => {
	const { api } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const logger = new api.Logger(settings);
	const at = Date.UTC(2026, 0, 2, 3, 4, 5, 6);
	settings.setLogging({ consoleTimestampEnabled: true, consoleTimeZone: 'offset:+09:00', consoleTimeFormat: 'iso-week-date' });
	assert.equal(logger._formatConsoleTimestamp(settings.getLogging(), at), '2026-W01-5');
	settings.setLogging({ consoleTimestampEnabled: true, consoleTimeZone: 'offset:+09:00', consoleTimeFormat: 'iso-ordinal-date' });
	assert.equal(logger._formatConsoleTimestamp(settings.getLogging(), at), '2026-002');
	settings.setLogging({ consoleTimestampEnabled: true, consoleTimeZone: 'offset:+09:00', consoleTimeFormat: 'yyyy-Www-eTHHmmssX' });
	assert.equal(logger._formatConsoleTimestamp(settings.getLogging(), at), '2026-W01-5T120405+09');
	settings.setLogging({ consoleTimestampEnabled: true, consoleTimeZone: 'UTC', consoleTimeFormat: 'yyyy-DDDTHH:mm:ss.SSSXXX' });
	assert.equal(logger._formatConsoleTimestamp(settings.getLogging(), at), '2026-002T03:04:05.006Z');
	settings.setLogging({ consoleTimestampEnabled: true, consoleTimeZone: 'Asia/Seoul', consoleTimeFormat: 'iso-time' });
	assert.equal(logger._formatConsoleTimestamp(settings.getLogging(), at), '12:04:05.006+09:00');
	settings.setLogging({ consoleTimestampEnabled: true, consoleTimeZone: 'system', consoleTimeFormat: 'iso-date' });
	assert.match(logger._formatConsoleTimestamp(settings.getLogging(), at), /^2026-01-0[12]$/);
	const boundary = Date.UTC(2020, 11, 31, 15, 30, 0, 0);
	settings.setLogging({ consoleTimestampEnabled: true, consoleTimeZone: 'Asia/Seoul', consoleTimeFormat: 'iso-week-date' });
	assert.equal(logger._formatConsoleTimestamp(settings.getLogging(), boundary), '2020-W53-5');
	settings.setLogging({ consoleTimestampEnabled: true, consoleTimeZone: 'Asia/Seoul', consoleTimeFormat: 'iso-ordinal-date' });
	assert.equal(logger._formatConsoleTimestamp(settings.getLogging(), boundary), '2021-001');
	assert.equal(settings._isValidConsoleTimeFormat('yyyy-Www-eTHHmmssX'), true);
	assert.equal(settings._isValidConsoleTimeFormat('yyyy-Woops'), false);
});

test('logger batches writes, trims immediately, and keeps legacy IDs stable after reload', () => {
	let writes = 0;
	let stored: any = null;
	const legacyMessage = `legacy-${'x'.repeat(700)}`;
	const { api, gmStore, dispatchGMValueChange } = loadUserscript({
		gmStore: {
			yt_comment_blocker_logs_v1: [{ at: 1, level: 'warn', message: legacyMessage }]
		},
		gmSetValue: (_key, value) => { writes += 1; stored = value; }
	});
	const config = { fileEnabled: true, consoleEnabled: false, level: 'info', retention: 500 };
	const settings = { getLogging: () => config, getVerboseLevel: () => 3 };
	const left = new api.Logger(settings);
	const stale = new api.Logger(settings);
	assert.equal(left._state.entries[0].id, stale._state.entries[0].id);
	assert.ok(left._state.entries[0].id.length < 160);
	left.info('left');
	left.info('left-2');
	assert.equal(left.getEntries().length, 3);
	assert.equal(writes, 1);
	assert.equal(stored.version, 2);
	gmStore.set('yt_comment_blocker_logs_v1', stored);
	const reloaded = new api.Logger(settings);
	dispatchGMValueChange('yt_comment_blocker_logs_v1', stale._state, 2);
	assert.equal(reloaded._state.entries.filter((entry: any) => entry.revision.writer === 'legacy').length, 1);

	for (let index = 0; index < 105; index += 1) left.info(`entry-${index}`);
	assert.equal(left.trimToRetention(100), true);
	assert.equal(left.getEntries().length, 100);
});

test('legacy log IDs converge across overlapping trimmed snapshots and old version 2 IDs', () => {
	const { api } = loadUserscript();
	const settings = { getLogging: () => ({ retention: 500 }), getVerboseLevel: () => 3 };
	const logger = new api.Logger(settings);
	const a = { at: 1, level: 'warn', message: 'A' };
	const b = { at: 2, level: 'warn', message: 'B' };
	const c = { at: 3, level: 'warn', message: 'C' };
	logger._state = logger._normalizeState([a, b]);
	logger._mergeRemote([b, c]);
	assert.deepEqual(Array.from(logger.getEntries(), (entry: any) => entry.message).sort(), ['A', 'B', 'C']);

	const oldVersionTwo = {
		version: 2,
		clearRevision: { counter: 0, writer: '' },
		entries: [{ ...b, id: 'legacy-0-old-index-based-id', revision: { counter: 1, writer: 'legacy' } }]
	};
	logger._mergeRemote(oldVersionTwo);
	assert.deepEqual(Array.from(logger.getEntries(), (entry: any) => entry.message).sort(), ['A', 'B', 'C']);
});

test('logging status rolls back after a batched save failure', async () => {
	const { api, context, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	settings.setLogging({ fileEnabled: true, consoleEnabled: false, level: 'info' });
	const logger = new api.Logger(settings);
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings, storage, pairStore, apiConfig, logger,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});
	manager.openSettings();
	context.GM_setValue = () => { throw new Error('quota'); };
	logger.info('will roll back');
	assert.match(document.querySelector('.tm-settings-panel').textContent, /1\/500개 저장/);
	await Promise.resolve();
	assert.match(document.querySelector('.tm-settings-panel').textContent, /0\/500개 저장/);
});

test('logger storage listeners converge two writers and preserve clear ordering', () => {
	const { api, dispatchGMValueChange } = loadUserscript();
	const config = { fileEnabled: true, consoleEnabled: false, level: 'info', retention: 500 };
	const settings = { getLogging: () => config, getVerboseLevel: () => 3 };
	const left = new api.Logger(settings);
	const right = new api.Logger(settings);
	const cloneState = (logger: any) => JSON.parse(JSON.stringify(logger._state));

	left.info('left');
	left.getEntries();
	const leftOnly = cloneState(left);
	right.info('right');
	right.getEntries();
	const rightOnly = cloneState(right);
	dispatchGMValueChange('yt_comment_blocker_logs_v1', rightOnly, 0);
	left.getEntries();
	dispatchGMValueChange('yt_comment_blocker_logs_v1', leftOnly, 1);
	right.getEntries();
	dispatchGMValueChange('yt_comment_blocker_logs_v1', cloneState(right), 0);
	dispatchGMValueChange('yt_comment_blocker_logs_v1', cloneState(left), 1);
	left.getEntries();
	right.getEntries();
	assert.equal(left._serializeState(), right._serializeState());
	assert.deepEqual(Array.from(left.getEntries(), (entry: any) => entry.message).sort(), ['left', 'right']);

	const staleAdditions = cloneState(right);
	left.clear();
	const clearState = cloneState(left);
	dispatchGMValueChange('yt_comment_blocker_logs_v1', clearState, 1);
	dispatchGMValueChange('yt_comment_blocker_logs_v1', staleAdditions, 0);
	dispatchGMValueChange('yt_comment_blocker_logs_v1', cloneState(right), 0);
	left.getEntries();
	right.getEntries();
	assert.equal(left._serializeState(), right._serializeState());
	assert.equal(left.getEntries().length, 0);
});

test('settings dialog saves validated console logging settings', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({ settings, storage, pairStore, apiConfig, pairService: new api.PairService(storage, pairStore, apiConfig, settings), getLastPairRunResult: () => null, refreshAfterStorageChange: () => {} });
	manager.openSettings();
	const input = document.querySelectorAll('input').find((item: any) => item.dataset.setting === 'console-log-prefix');
	const format = document.querySelectorAll('select').find((item: any) => item.dataset.setting === 'console-log-time-format');
	const zone = document.querySelectorAll('select').find((item: any) => item.dataset.setting === 'console-log-timezone');
	input.value = '[CONSOLE]';
	input.dispatchEvent({ type: 'change' });
	format.value = 'iso-basic';
	format.dispatchEvent({ type: 'change' });
	zone.value = 'Asia/Seoul';
	zone.dispatchEvent({ type: 'change' });
	assert.equal(settings.getLogging().consolePrefix, '[CONSOLE]');
	assert.equal(settings.getLogging().consoleTimeFormat, 'iso-basic');
	assert.equal(settings.getLogging().consoleTimeZone, 'Asia/Seoul');
});

test('settings dialog updates comment block mode', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();
	const blockModeSelect = document.querySelectorAll('select').find((select: any) => select.dataset.setting === 'comment-block-mode');
	blockModeSelect.value = 'placeholder-reveal';
	blockModeSelect.dispatchEvent({ type: 'change' });

	assert.equal(settings.getCommentBlockMode(), 'placeholder-reveal');
});

test('settings dialog updates display size levels', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();
	const selects = document.querySelectorAll('select');
	const fontSizeSelect = selects.find((select: any) => select.dataset.setting === 'font-size-level');
	const uiScaleSelect = selects.find((select: any) => select.dataset.setting === 'ui-scale-level');
	fontSizeSelect.value = '5';
	fontSizeSelect.dispatchEvent({ type: 'change' });
	uiScaleSelect.value = '1';
	uiScaleSelect.dispatchEvent({ type: 'change' });

	assert.equal(settings.getFontSizeLevel(), 5);
	assert.equal(settings.getUiScaleLevel(), 1);
	assert.equal(document.documentElement.style.getPropertyValue('--tm-font-scale'), '1.24');
	assert.equal(document.documentElement.style.getPropertyValue('--tm-ui-scale'), '0.92');
});

test('display size levels normalize invalid stored values', () => {
	const { api } = loadUserscript({
		gmStore: {
			app_settings_v1: {
				fontSizeLevel: 9,
				uiScaleLevel: 'large'
			}
		}
	});
	const settings = new api.AppSettingsStorage();

	assert.equal(settings.getFontSizeLevel(), 3);
	assert.equal(settings.getUiScaleLevel(), 3);
});

test('theme settings persist validated colors and resolve YouTube dark mode', () => {
	const { api, document } = loadUserscript({
		gmStore: {
			app_settings_v1: {
				themeMode: 'custom',
				themeCustom: { primary: '#ABCDEF', border: 'invalid' }
			}
		}
	});
	const settings = new api.AppSettingsStorage();
	assert.equal(settings.getThemeMode(), 'custom');
	assert.equal(settings.getThemeCustom().primary, '#abcdef');
	assert.equal(settings.getThemeCustom().border, '#d0d7de');
	assert.ok(document.documentElement.classList.contains('tm-theme-custom'));
	assert.equal(document.documentElement.style.getPropertyValue('--tm-theme-primary'), '#abcdef');

	const app = document.createElement('ytd-app');
	app.setAttribute('dark', '');
	document.body.appendChild(app);
	settings.setThemeMode('youtube');
	assert.ok(document.documentElement.classList.contains('tm-theme-dark'));
	settings.setThemeMode('youtube-inverted');
	assert.ok(document.documentElement.classList.contains('tm-theme-light'));
});

test('YouTube theme observers ignore userscript classes and stay stable', () => {
	const { api, document } = loadUserscript();
	const app = document.createElement('ytd-app');
	app.setAttribute('dark', '');
	document.body.appendChild(app);
	const settings = new api.AppSettingsStorage();
	settings.setThemeMode('youtube');
	let applyCalls = 0;
	const apply = settings._applyThemeSettings.bind(settings);
	settings._applyThemeSettings = () => {
		applyCalls += 1;
		apply();
	};

	assert.deepEqual(Array.from(settings._youtubeRootThemeObserver.observeCalls[0].options.attributeFilter), ['dark']);
	settings._youtubeRootThemeObserver.trigger([{ target: document.documentElement, attributeName: 'class' }]);
	assert.equal(applyCalls, 0);
	settings._youtubeAppThemeObserver.trigger([{ target: app, attributeName: 'dark' }]);
	assert.equal(applyCalls, 1);
	assert.ok(document.documentElement.classList.contains('tm-theme-dark'));

	settings.setThemeMode('youtube-inverted');
	assert.ok(document.documentElement.classList.contains('tm-theme-light'));
	settings._youtubeAppThemeObserver.trigger([{ target: app, attributeName: 'class' }]);
	assert.equal(applyCalls, 3);
});

test('YouTube theme discovery ignores unrelated body mutations and stops after finding ytd-app', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	assert.equal(settings._youtubeRootThemeObserver.disconnected, true);
	assert.equal(settings._youtubeAppReplacementObserver.disconnected, true);

	settings.setThemeMode('youtube');
	assert.equal(settings._youtubeAppDiscoveryObserver.observeCalls[0].options.childList, true);
	assert.equal(settings._youtubeAppDiscoveryObserver.observeCalls[0].options.subtree, undefined);
	assert.equal(settings._youtubeAppReplacementObserver.observeCalls[0].options.childList, true);
	assert.equal(settings._youtubeAppReplacementObserver.observeCalls[0].options.subtree, undefined);
	let lookups = 0;
	const watch = settings._watchYouTubeThemeTarget.bind(settings);
	settings._watchYouTubeThemeTarget = () => { lookups += 1; watch(); };
	const unrelated = document.createElement('div');
	settings._youtubeAppDiscoveryObserver.trigger([{ addedNodes: [unrelated], removedNodes: [] }]);
	assert.equal(lookups, 0);

	const app = document.createElement('ytd-app');
	document.body.appendChild(app);
	settings._youtubeAppDiscoveryObserver.trigger([{ addedNodes: [app], removedNodes: [] }]);
	assert.equal(lookups, 1);
	assert.equal(settings._youtubeAppDiscoveryObserver.disconnected, true);
	assert.equal(settings._youtubeThemeTarget, app);

	const replacement = document.createElement('ytd-app');
	document.body.removeChild(app);
	document.body.appendChild(replacement);
	settings._youtubeAppReplacementObserver.trigger([{ addedNodes: [replacement], removedNodes: [app] }]);
	assert.equal(lookups, 2);
	assert.equal(settings._youtubeThemeTarget, replacement);
});

test('settings dialog exposes all theme modes and custom editor', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();
	const modeSelect = document.querySelectorAll('select').find((select: any) => select.dataset.setting === 'theme-mode');
	assert.equal(modeSelect.options.length, 7);
	modeSelect.value = 'custom';
	modeSelect.dispatchEvent({ type: 'change' });
	assert.equal(settings.getThemeMode(), 'custom');
	assert.ok(document.querySelectorAll('.tm-dialog').some((dialog: any) => dialog.textContent.includes('테마 커스텀')));
});

test('settings dialog updates the identity block method', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();
	const matchModeSelect = document.querySelectorAll('select').find((select: any) => select.dataset.setting === 'block-match-mode');
	matchModeSelect.value = 'pair';
	matchModeSelect.dispatchEvent({ type: 'change' });

	assert.equal(settings.getBlockMatchMode(), 'pair');
});

test('block and keyword automation dialog saves keyword settings', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openBlockKeywordAutomation();
	const keywordInput = document.querySelectorAll('textarea').find((item: any) => item.dataset.setting === 'keyword-rules');
	keywordInput.value = 'spam\nPromo';
	keywordInput.dispatchEvent({ type: 'change' });

	assert.deepEqual(Array.from(settings.getKeywordAutomation().keywords), ['spam', 'Promo']);
	const patternInput = document.querySelectorAll('input').find((item: any) => item.dataset.setting === 'regex-pattern');
	const flagsInput = document.querySelectorAll('input').find((item: any) => item.dataset.setting === 'regex-flags');
	patternInput.value = '^@promo';
	flagsInput.value = 'i';
	document.querySelectorAll('button').find((button: any) => button.textContent === '추가').click();
	const regex = storage.all().find((item: any) => item.type === 'regex');
	assert.equal(regex.value, '^@promo');
	assert.equal(regex.flags, 'i');
});

test('block and keyword automation dialog links settings and block list', async () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openBlockKeywordAutomation();
	const buttons = document.querySelector('.tm-dialog footer').querySelectorAll('button');
	assert.deepEqual(buttons.map((button: any) => button.textContent), ['차단 목록 열기', '설정 열기', '닫기']);
	buttons[0].click();
	await Promise.resolve();
	assert.ok(document.querySelector('.tm-automation-entry'));
	assert.ok(document.querySelectorAll('button').some((button: any) => button.textContent === '차단 및 키워드 자동 처리 열기'));

	manager.openSettings();
	const openAutomation = document.querySelectorAll('button').find((button: any) => button.textContent === '차단 및 키워드 자동 처리 열기');
	const enabled = document.querySelectorAll('input').find((input: any) => input.dataset.setting === 'keyword-automation-enabled');
	enabled.checked = false;
	enabled.dispatchEvent({ type: 'change' });
	assert.equal(settings.isKeywordAutomationEnabled(), false);
	openAutomation.click();
	assert.ok(document.querySelector('.tm-automation-panel'));
});

test('settings dialog confirms and resets app settings', async () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	settings.setHandleCaseSensitive(true);
	settings.setAutoAddRegexHandlesEnabled(true);
	settings.setBlockMatchMode('pair');
	settings.setKeywordAutomation({
		keywords: ['spam'],
		fields: { commentText: false, handle: true, pinned: true },
		actions: { dislike: true, blockHandle: true, createPair: true }
	});
	settings.setDislikeMode('always');
	settings.setCommentBlockMode('placeholder-reveal');
	settings.setFontSizeLevel(5);
	settings.setLogging({ level: 'info' });
	settings.setPairLookupMethod('create', 'api');
	storage.addHandle('@preserved');
	apiConfig.setApiKey('test-key');
	settings.setUiScaleLevel(1);

	manager.openSettings();
	const resetButton = document.querySelector('#tm-settings-reset button.danger');
	assert.equal(resetButton.textContent, api.t('resetSettings'));
	resetButton.click();
	const confirmation = document.querySelectorAll('.tm-dialog').at(-1);
	assert.match(confirmation.textContent, /키워드 규칙과 동작, 로깅, 채널 조회/);
	const confirmButtons = confirmation.querySelectorAll('button');
	assert.ok(confirmButtons[1].className.includes('danger'));
	confirmButtons[0].click();
	await Promise.resolve();
	assert.deepEqual(Array.from(settings.getKeywordAutomation().keywords), ['spam']);
	assert.equal(settings.getLogging().level, 'info');
	assert.equal(settings.getPairLookupMethod('create'), 'api');

	resetButton.click();
	document.querySelectorAll('.tm-dialog').at(-1).querySelectorAll('button')[1].click();
	await Promise.resolve();

	assert.equal(settings.isHandleCaseSensitive(), false);
	assert.equal(settings.isAutoAddRegexHandlesEnabled(), false);
	assert.equal(settings.getBlockMatchMode(), 'handle');
	assert.deepEqual(Array.from(settings.getKeywordAutomation().keywords), []);
	assert.equal(settings.getDislikeMode(), 'none');
	assert.equal(settings.getCommentBlockMode(), 'hide');
	assert.equal(settings.getFontSizeLevel(), 3);
	assert.equal(settings.getUiScaleLevel(), 3);
	assert.equal(settings.getLogging().level, 'warn');
	assert.equal(settings.getPairLookupMethod('create'), 'page');
	assert.equal(storage.all()[0].value, '@preserved');
	assert.equal(apiConfig.getApiKey(), 'test-key');
});

test('settings and block list dialogs can open each other', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();
	const openListButton = document.querySelectorAll('button').find((button: any) => button.textContent === '차단 목록 열기');
	openListButton.click();
	assert.equal(document.querySelectorAll('.tm-dialog').length, 1);
	assert.ok(document.querySelectorAll('.tm-dialog').some((dialog: any) => dialog.textContent.includes('차단된 채널')));

	const openSettingsButton = document.querySelectorAll('button').find((button: any) => button.textContent === '설정 열기');
	openSettingsButton.click();
	assert.equal(document.querySelectorAll('.tm-dialog').length, 1);
	assert.ok(document.querySelectorAll('.tm-dialog').some((dialog: any) => dialog.textContent.includes('표시 크기')));
});

test('manager settings boundary reports logging validation and persistence failures', () => {
	const { api } = loadUserscript();
	const config = { consolePrefix: '[TEST]', consoleTimeFormat: 'iso', consoleTimeZone: 'system', retention: 500 };
	const validation = api.saveManagerLoggingSettings({
		setLogging: () => null,
		getLastSaveError: () => null,
		getLogging: () => ({}),
		getLoggingValidationError: () => 'consolePrefix'
	}, null, config);
	assert.equal(validation.ok, false);
	assert.equal(validation.validationError, 'consolePrefix');
	const persistence = api.saveManagerLoggingSettings({ setLogging: () => null, getLastSaveError: () => new Error('write') }, null, config);
	assert.equal(persistence.persistenceFailed, true);
	const trimFailure = api.saveManagerLoggingSettings({ setLogging: () => ({}) }, { trimToRetention: () => false }, config);
	assert.equal(trimFailure.persistenceFailed, true);
});

test('block list restores view state, resets filters, and prunes stale selections', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});
	storage.setAll([
		{ type: 'handle', value: '@alpha' },
		{ type: 'regex', value: '^@promo', flags: 'i' }
	]);

	manager.openList();
	let search = document.querySelector('[data-manager-filter="search"]');
	let type = document.querySelector('[data-manager-filter="type"]');
	let handleOnly = document.querySelector('[data-manager-tag="handle-only"]');
	search.value = 'alpha';
	search.dispatchEvent({ type: 'input' });
	type.value = 'handle';
	type.dispatchEvent({ type: 'change' });
	handleOnly.checked = true;
	handleOnly.dispatchEvent({ type: 'change' });
	document.querySelector('.tm-item-check').checked = true;
	document.querySelector('.tm-item-check').dispatchEvent({ type: 'change' });
	document.querySelector('.tm-content').scrollTop = 180;

	const openSettings = document.querySelectorAll('button').find((button: any) => button.textContent === '설정 열기');
	openSettings.click();
	const openList = document.querySelectorAll('button').find((button: any) => button.textContent === '차단 목록 열기');
	openList.click();
	search = document.querySelector('[data-manager-filter="search"]');
	type = document.querySelector('[data-manager-filter="type"]');
	handleOnly = document.querySelector('[data-manager-tag="handle-only"]');
	assert.equal(search.value, 'alpha');
	assert.equal(type.value, 'handle');
	assert.equal(handleOnly.checked, true);
	assert.equal(document.querySelector('.tm-item-check').checked, true);
	assert.equal(document.querySelector('.tm-content').scrollTop, 180);

	const resetFilters = document.querySelectorAll('button').find((button: any) => button.textContent === '필터 초기화');
	resetFilters.click();
	assert.equal(search.value, '');
	assert.equal(type.value, 'all');
	assert.equal(handleOnly.checked, false);
	assert.equal(document.querySelector('.tm-item-check').checked, true);

	storage.remove({ type: 'handle', value: '@alpha' });
	api.Dialog.closeAll('navigate');
	manager.openList();
	assert.equal(manager._listViewState.selection.length, 0);
});

test('large block-list searches reuse the item search index', () => {
	const { api, context, document, flushAnimationFrames } = loadUserscript({ deferAnimationFrames: true });
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	storage.setAll(Array.from({ length: 1000 }, (_: unknown, index: number) => ({
		type: 'handle',
		value: `@user${index}`
	})));
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openList();
	const initialBuilds = context.__ytCommentBlockerPerf.managerIndexBuilds;
	const search = document.querySelector('[data-manager-filter="search"]');
	search.value = 'user99';
	search.dispatchEvent({ type: 'input' });
	flushAnimationFrames();

	assert.equal(context.__ytCommentBlockerPerf.managerIndexBuilds, initialBuilds);
	assert.equal(document.querySelector('.tm-block-list').children.length, 11);
});

test('settings dialog uses grouped task list layout', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();

	assert.ok(document.querySelector('.tm-settings-panel'));
	assert.ok(document.querySelector('.tm-settings-intro').textContent.includes('자동으로 저장'));
	assert.equal(document.querySelectorAll('.tm-settings-list > .tm-setting-group').length, 8);
	assert.equal(document.querySelectorAll('.tm-setting-controls').length, 8);
});

test('settings options mark their default values', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});

	manager.openSettings();
	const defaults = [
		['block-match-mode', 'handle'],
		['dislike-mode', 'none'],
		['comment-block-mode', 'hide'],
		['console-log-time-format', 'iso'],
		['handle-lookup-interval', '600'],
		['verbose-level', '3'],
		['font-size-level', '3'],
		['ui-scale-level', '3'],
		['theme-mode', 'system']
	];
	for (const [setting, value] of defaults) {
		const select = document.querySelectorAll('select').find((item: any) => item.dataset.setting === setting);
		const option = select.options.find((item: any) => item.value === value);
		assert.ok(option.className.includes('tm-default-option'), `${setting} default option is not marked`);
		assert.match(option.textContent, /\(기본\)$/);
	}
	const loggingDefaults = [
		['warn', '경고 및 오류'],
		['500', '500개']
	];
	const selects = document.querySelectorAll('select').filter((item: any) => !item.dataset.setting);
	for (const [value, label] of loggingDefaults) {
		const option = selects.flatMap((select: any) => select.options).find((item: any) => item.value === value);
		assert.ok(option.className.includes('tm-default-option'));
		assert.equal(option.textContent, `${label} (기본)`);
	}
});

test('settings and block list keep saved and entered API keys outside the page DOM', () => {
	const initialKey = 'stored-secret-12345';
	const replacement = 'replacement-secret-67890';
	const { api, context, document } = loadUserscript({
		gmStore: { youtube_data_api_v3_config: { apiKey: initialKey } }
	});
	const app = new api.App();
	const button = (label: string) => document.querySelectorAll('button').find((item: any) => item.textContent === api.t(label));

	app.manager.openList();
	assert.equal(document.querySelector('input[type="password"]'), null);
	assert.ok(!document.body.textContent.includes(initialKey));
	assert.equal(button('apiKeySave'), undefined);
	api.Dialog.closeAll();

	app.manager.openSettings();
	assert.equal(document.querySelector('input[type="password"]'), null);
	assert.ok(document.body.textContent.includes(api.t('apiKeyStatusSaved')));
	assert.ok(!document.body.textContent.includes(initialKey));
	assert.equal(button('apiKeyTest').disabled, false);

	context.prompt = (...args: unknown[]) => {
		assert.deepEqual(args, [api.t('apiKeyPrompt')]);
		return null;
	};
	button('apiKeySave').click();
	assert.equal(app.apiConfig.getApiKey(), initialKey);
	context.prompt = () => ' ';
	button('apiKeySave').click();
	assert.equal(app.apiConfig.getApiKey(), initialKey);
	context.prompt = () => replacement;
	button('apiKeySave').click();
	assert.equal(app.apiConfig.getApiKey(), replacement);
	assert.ok(!document.body.textContent.includes(replacement));
	assert.ok(!document.body.textContent.includes('repl...7890'));
	button('apiKeyClear').click();
	assert.equal(app.apiConfig.hasApiKey(), false);
	assert.equal(button('apiKeyTest').disabled, true);
	api.Dialog.closeAll();
});

test('API error diagnostics show category and HTTP status without response text', async () => {
	const { api, context, document, gmStore } = loadUserscript({ language: 'en-US' });
	const app = new api.App();
	app.apiConfig.setApiKey('test-key');
	const responseSecret = 'private-response-marker';
	context.fetch = async () => ({
		ok: false, status: 403,
		json: async () => ({ error: { message: responseSecret, errors: [{ reason: 'quotaExceeded' }] } })
	});
	const operation = await app.testApiKey();
	assert.equal(operation.result.category, 'quota');
	assert.equal(operation.result.httpStatus, 403);
	assert.equal(JSON.stringify(operation.result).includes(responseSecret), false);
	assert.equal(JSON.stringify(gmStore.get('youtube_data_api_v3_config')).includes(responseSecret), false);
	app.manager.openSettings();
	assert.match(document.querySelector('.tm-settings-panel').textContent, /Quota exceeded \(403\)/);
	assert.equal(document.querySelector('.tm-settings-panel').textContent.includes(responseSecret), false);
	app.settings.setPairLookupMethod('create', 'api');
	await assert.rejects(app.pairService.resolveHandleToUcid('@alpha'), (error: Error) => {
		assert.match(error.message, /Quota exceeded \(403\)/);
		return !error.message.includes(responseSecret);
	});
	api.Dialog.closeAll();
});

test('manual pair actions require a key only for the API lookup that will run', async () => {
	const { api, document } = loadUserscript();
	const app = new api.App();
	app.storage.addHandle('@alpha');
	app.settings.setPairLookupMethod('create', 'page-api');
	const calls: [string, string[] | undefined][] = [];
	app.runPairUpdate = async (mode: string, handles?: string[]) => {
		calls.push([mode, handles && Array.from(handles)]);
		return { created: 0, refreshed: 0, failed: 0, mismatches: 0, skipped: 0, addedIds: 0, items: [] };
	};
	const button = (label: string) => document.querySelectorAll('button').find((item: any) => item.textContent === api.t(label));

	app.manager.openSettings();
	assert.equal(button('apiKeyTest').disabled, true);
	assert.equal(button('pairCreate'), undefined);
	api.Dialog.closeAll();

	app.manager.openList();
	const bulk = document.querySelectorAll('select').find((item: any) => item.options.some((option: any) => option.value === 'update'));
	assert.equal(button('pairCreate').disabled, false);
	assert.equal(button('pairUpdate').disabled, false);
	button('pairCreate').click();
	await new Promise(resolve => setTimeout(resolve, 0));
	assert.deepEqual(calls, [['create', undefined]]);

	const item = document.querySelector('.tm-item-check');
	item.checked = true;
	item.dispatchEvent({ type: 'change' });
	bulk.value = 'update';
	bulk.dispatchEvent({ type: 'change' });
	assert.equal(button('execute').disabled, false);
	button('execute').click();
	await new Promise(resolve => setTimeout(resolve, 0));
	assert.deepEqual(calls.at(-1), ['update', ['@alpha']]);

	app.settings.setPairLookupMethod('update', 'api');
	app.refreshUiOnly();
	assert.equal(button('pairUpdate').disabled, false);
	assert.equal(button('execute').disabled, false);
	app.storage.addId('UC1234567890');
	app.pairStore.upsertPair({ handle: '@alpha', ucid: 'UC1234567890', status: 'verified' });
	app.refreshAfterStorageChange();
	assert.equal(button('pairUpdate').disabled, true);
	assert.equal(button('execute').disabled, true);

	app.storage.addHandle('@missing');
	app.settings.setPairLookupMethod('create', 'api');
	app.refreshUiOnly();
	assert.equal(button('pairCreate').disabled, true);
	app.apiConfig.setApiKey('test-key');
	app.refreshUiOnly();
	assert.equal(button('pairCreate').disabled, false);
	assert.equal(button('pairUpdate').disabled, false);
	assert.equal(button('execute').disabled, false);
	api.Dialog.closeAll();
});

test('a fresh pair does not block keyless refresh of other handles', () => {
	const { api, document } = loadUserscript();
	const app = new api.App();
	app.storage.addHandle('@fresh');
	app.storage.addHandle('@missing');
	app.storage.addId('UC1234567890');
	app.pairStore.upsertPair({ handle: '@fresh', ucid: 'UC1234567890', status: 'verified', verifiedAt: Date.now() });
	app.settings.setPairLookupMethod('update', 'api');
	const updateButton = () => document.querySelectorAll('button').find((item: any) => item.textContent === api.t('pairUpdate'));

	app.manager.openList();
	assert.equal(updateButton().disabled, false);

	const freshRow = document.querySelectorAll('.tm-block-label').find((label: any) => label.textContent === '@fresh').closest('li');
	const check = freshRow.querySelector('.tm-item-check');
	check.checked = true;
	check.dispatchEvent({ type: 'change' });
	const bulk = document.querySelectorAll('select').find((item: any) => item.options.some((option: any) => option.value === 'update'));
	bulk.value = 'update';
	bulk.dispatchEvent({ type: 'change' });
	const execute = document.querySelectorAll('button').find((item: any) => item.textContent === api.t('execute'));
	assert.equal(execute.disabled, true);

	app.manager.openSettings('pairing');
	const interval = document.querySelector('[data-setting="handle-lookup-interval"]');
	interval.value = 'always';
	interval.dispatchEvent({ type: 'change' });
	assert.equal(updateButton().disabled, true);
	api.Dialog.closeAll();
});

test('api busy state shows a loading bar', () => {
	const { api, document } = loadUserscript({
		gmStore: {
			youtube_data_api_v3_config: {
				version: 1,
				apiKey: 'abc123'
			}
		}
	});
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	let resolveTest: any = null;
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {},
		testApiKey: () => new Promise(resolve => {
			resolveTest = resolve;
		})
	});

	manager.openSettings();
	const testButton = document.querySelectorAll('button').find((button: any) => button.textContent === 'API 키 테스트');
	testButton.click();
	const progress = document.querySelector('.tm-progress');

	assert.equal(progress.hidden, false);
	assert.equal(testButton.disabled, true);
	assert.equal(testButton.textContent, 'API 키를 테스트하는 중입니다...');
	resolveTest({ category: 'ok', message: 'ok', httpStatus: 200 });
});

test('settings and list track overlapping API tests and pair work independently', async () => {
	for (const first of ['api', 'pair']) {
		const { api, document } = loadUserscript();
		const app = new api.App();
		app.apiConfig.setApiKey('test-key');
		let finishApi: () => void = () => {};
		let finishPair: () => void = () => {};
		app.pairService.testApiKey = () => new Promise(resolve => {
			finishApi = () => resolve({ checkedAt: 100, ok: true, category: 'ok', httpStatus: 200, message: 'OK' });
		});
		app.runPairUpdate = () => new Promise(resolve => {
			finishPair = () => resolve({ created: 0, refreshed: 0, failed: 0, mismatches: 0, skipped: 0, addedIds: 0, items: [] });
		});
		app.manager.openSettings();
		const testButton = document.querySelectorAll('button').find((button: any) => button.textContent === api.t('apiKeyTest'));
		testButton.click();
		app.manager.openList();
		const createButton = document.querySelectorAll('button').find((button: any) => button.textContent === api.t('pairCreate'));
		const [apiProgress, pairProgress] = document.querySelectorAll('.tm-progress');
		createButton.click();
		assert.equal(apiProgress.hidden, false);
		assert.equal(pairProgress.hidden, false);
		if (first === 'api') finishApi();
		else finishPair();
		await new Promise(resolve => setTimeout(resolve, 0));
		assert.equal(apiProgress.hidden, first === 'api');
		assert.equal(pairProgress.hidden, first === 'pair');
		assert.equal(testButton.disabled, first === 'pair');
		assert.equal(createButton.disabled, first === 'api');

		if (first === 'api') finishPair();
		else finishApi();
		await new Promise(resolve => setTimeout(resolve, 0));
		assert.equal(apiProgress.hidden, true);
		assert.equal(pairProgress.hidden, true);
		assert.equal(testButton.disabled, false);
		assert.equal(createButton.disabled, false);
		assert.equal(app.apiConfig.getLastTestResult().category, 'ok');
		api.Dialog.closeAll();
	}
});

test('closing settings invalidates a pending API result before reopening', async () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	apiConfig.setApiKey('test-key');
	let resolveTest: any = null;
	const manager = new api.BlockListManager({
		settings,
		storage,
		pairStore,
		apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {},
		testApiKey: () => new Promise(resolve => { resolveTest = resolve; })
	});

	manager.openSettings();
	document.querySelectorAll('button').find((button: any) => button.textContent === 'API 키 테스트').click();
	api.Dialog.closeAll('close');
	resolveTest({ category: 'ok', message: 'late result', httpStatus: 200 });
	await Promise.resolve();
	await Promise.resolve();

	manager.openSettings();
	const progress = document.querySelector('.tm-progress');
	assert.equal(progress.hidden, true);
	assert.equal(document.querySelectorAll('.tm-dialog').length, 1);
	api.Dialog.closeAll();
});

test('paired blocked IDs share their handle row and remain searchable', () => {
	const id = 'UC12345678901234567890';
	const items: any[] = [{ type: 'handle', value: '@one' }, { type: 'id', value: id }, { type: 'id', value: 'UC09876543210987654321' }];
	const view = groupPairedRules(items, (handle: string) => handle === '@one' ? { ucid: id } : null);
	assert.deepEqual(Array.from(view.items, (item: any) => item.value), ['@one', 'UC09876543210987654321']);
	assert.equal(view.byId.get(id)![0].value, '@one');
});

test('paired row can be found by UCID and ID filter', () => {
	const { api, document, flushAnimationFrames } = loadUserscript({ deferAnimationFrames: true });
	const app = new api.App();
	const id = 'UC12345678901234567890';
	app.storage.addHandle('@paired');
	app.storage.addId(id);
	app.pairStore.upsertPair({ handle: '@paired', ucid: id });
	app.manager.openList();
	assert.equal(document.querySelector('.tm-block-list').children.length, 1);
	const search = document.querySelector('[data-manager-filter="search"]');
	search.value = id;
	search.dispatchEvent({ type: 'input' });
	flushAnimationFrames();
	assert.ok(document.querySelector('.tm-block-list').textContent.includes('@paired'));
	const type = document.querySelector('[data-manager-filter="type"]');
	type.value = 'id';
	type.dispatchEvent({ type: 'change' });
	assert.equal(document.querySelector('.tm-block-list').children.length, 1);
	assert.ok(document.querySelector('.tm-block-list').textContent.includes('@paired'));
});

test('export does not attach a pair to a different stored case variant', () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const id = 'UC12345678901234567890';
	app.settings.setHandleCaseSensitive(true);
	app.storage.addHandle('@Foo');
	app.storage.addHandle('@foo');
	app.storage.addId(id);
	app.pairStore.upsertPair({ handle: '@foo', ucid: id });
	app.settings.setHandleCaseSensitive(false);
	const backup = JSON.parse(app.manager._getExportPayload().json);
	assert.equal(backup.pairs.length, 1);
	assert.equal(backup.pairs[0].handle, '@foo');
	assert.equal(backup.items.some((item: any) => item.value === '@Foo'), true);
});

test('backup preserves distinct case spellings of paired rule and metadata', () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const id = 'UC12345678901234567890';
	app.storage.addHandle('@Foo');
	app.storage.addId(id);
	app.pairStore.upsertPair({ handle: '@foo', ucid: id });
	const backup = JSON.parse(app.manager._getExportPayload().json);
	assert.equal(backup.pairs.length, 1);
	assert.equal(backup.pairs[0].handle, '@foo');
	assert.equal(backup.pairs[0].ruleHandle, '@Foo');
});

test('settings imports ignore stale file reads and closed dialogs', async () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings, storage, pairStore, apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});
	const backup = (mode: string) => JSON.stringify({ format: 'youtube-comment-blocker-settings', version: 1, settings: { ...settings.getState(), dislikeMode: mode } });
	let resolveFirst: (text: string) => void = () => {};
	manager.openSettings();
	let input = document.querySelectorAll('#tm-settings-reset input').find((item: any) => item.type === 'file');
	input.files = [{ size: 1, text: () => new Promise(resolve => { resolveFirst = resolve; }) }];
	input.dispatchEvent({ type: 'change' });
	input.files = [{ size: 1, text: async () => backup('always') }];
	input.dispatchEvent({ type: 'change' });
	await new Promise(resolve => setTimeout(resolve, 0));
	resolveFirst(backup('new-hidden'));
	await new Promise(resolve => setTimeout(resolve, 0));
	assert.equal(document.querySelectorAll('.tm-dialog').length, 2);
	document.querySelectorAll('.tm-dialog').at(-1).querySelectorAll('button')[1].click();
	await Promise.resolve();
	assert.equal(settings.getDislikeMode(), 'always');
	input.files = [{ size: 1, text: async () => backup('new-hidden') }];
	input.dispatchEvent({ type: 'change' });
	await new Promise(resolve => setTimeout(resolve, 0));
	const oldConfirmation = document.querySelectorAll('.tm-dialog').at(-1);
	let resolveNewer: (text: string) => void = () => {};
	input.files = [{ size: 1, text: () => new Promise(resolve => { resolveNewer = resolve; }) }];
	input.dispatchEvent({ type: 'change' });
	oldConfirmation.querySelectorAll('button')[1].click();
	await Promise.resolve();
	assert.equal(settings.getDislikeMode(), 'always');
	api.Dialog.closeAll();
	resolveNewer(backup('new-hidden'));
	await Promise.resolve();

	manager.openSettings();
	input = document.querySelectorAll('#tm-settings-reset input').find((item: any) => item.type === 'file');
	let resolveAfterClose: (text: string) => void = () => {};
	input.files = [{ size: 1, text: () => new Promise(resolve => { resolveAfterClose = resolve; }) }];
	input.dispatchEvent({ type: 'change' });
	api.Dialog.closeAll('navigate');
	resolveAfterClose(backup('new-hidden'));
	await Promise.resolve();
	assert.equal(document.querySelectorAll('.tm-dialog').length, 0);
	assert.equal(settings.getDislikeMode(), 'always');
});

test('invalid block list JSON keeps the import dialog open in every language', () => {
	const { api, document } = loadUserscript();
	const manager = new api.BlockListManager({});
	for (const locale of ['en', 'ko', 'ja-jp', 'de-de', 'zh-cn', 'zh-tw', 'fr-fr', 'pt-br', 'ru-ru', 'id-id']) {
		api.setLanguagePreference(locale);
		manager.importList();
		const dialog = document.querySelector('.tm-dialog');
		const input = dialog.querySelector('textarea');
		input.value = '{"version":3,"items":[invalid]}';
		dialog.querySelectorAll('button')[1].click();
		assert.equal(document.querySelector('.tm-dialog'), dialog);
		assert.equal(input.value, '{"version":3,"items":[invalid]}');
		assert.equal(document.querySelector('.tm-toast').textContent, api.t('blockListImportInvalid'));
		dialog.querySelectorAll('button')[0].click();
	}
});

test('settings backup UI exports and confirms valid imports without losing state on invalid or cancelled files', async () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({
		settings, storage, pairStore, apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});
	const downloads: string[] = [];
	manager._downloadExport = (_name: string, content: string) => downloads.push(content);
	manager.openSettings();
	const buttons = document.querySelectorAll('#tm-settings-reset button');
	buttons.find((button: any) => button.textContent === api.t('settingsExport')).click();
	const backup = JSON.parse(downloads[0]);
	assert.equal(backup.format, 'youtube-comment-blocker-settings');
	assert.equal(backup.version, 1);
	assert.equal(backup.settings.dislikeMode, 'none');
	assert.equal('apiKey' in backup.settings, false);
	const prefix = document.querySelector('[data-setting="console-log-prefix"]');
	const savedPrefix = settings.getLogging().consolePrefix;
	prefix.value = 'unsaved prefix';
	prefix.dispatchEvent({ type: 'input' });
	const input = document.querySelectorAll('#tm-settings-reset input').find((item: any) => item.type === 'file');
	const choose = async (text: string) => {
		input.files = [{ size: text.length, text: async () => text }];
		input.value = 'selected.json';
		input.dispatchEvent({ type: 'change' });
		await new Promise(resolve => setTimeout(resolve, 0));
		assert.equal(input.value, '');
	};
	await choose('{bad json');
	assert.equal(document.querySelector('.tm-toast').textContent, api.t('settingsImportInvalid'));
	assert.equal(settings.getDislikeMode(), 'none');
	api.Dialog.refreshAll();
	assert.equal(prefix.value, 'unsaved prefix');
	backup.settings.dislikeMode = 'always';
	await choose(JSON.stringify(backup));
	let confirm = document.querySelectorAll('.tm-dialog').at(-1);
	api.setLanguagePreference('en');
	api.Dialog.refreshAll();
	assert.equal(confirm.querySelector('header').textContent, api.t('settingsImport'));
	assert.equal(confirm.querySelector('.tm-content').textContent, api.t('settingsImportConfirm'));
	assert.equal(confirm.querySelectorAll('button')[0].textContent, api.t('close'));
	assert.equal(confirm.querySelectorAll('button')[1].textContent, api.t('settingsImport'));
	assert.ok(confirm.querySelectorAll('button')[1].classList.contains('danger'));
	confirm.querySelectorAll('button')[0].click();
	await Promise.resolve();
	assert.equal(settings.getDislikeMode(), 'none');
	api.Dialog.refreshAll();
	assert.equal(prefix.value, 'unsaved prefix');
	await choose(JSON.stringify(backup));
	confirm = document.querySelectorAll('.tm-dialog').at(-1);
	confirm.querySelectorAll('button')[1].click();
	await Promise.resolve();
	assert.equal(settings.getDislikeMode(), 'always');
	assert.equal(document.querySelector('.tm-toast').textContent, api.t('settingsImportSuccess'));
	assert.equal(prefix.value, savedPrefix);
	prefix.value = 'second unsaved prefix';
	prefix.dispatchEvent({ type: 'input' });
	settings.importSettings = () => 'failed';
	await choose(JSON.stringify(backup));
	confirm = document.querySelectorAll('.tm-dialog').at(-1);
	confirm.querySelectorAll('button')[1].click();
	await Promise.resolve();
	assert.equal(document.querySelector('.tm-toast').textContent, api.t('storageSaveFailed'));
	assert.equal(settings.getDislikeMode(), 'always');
	assert.ok(document.querySelector('.tm-settings-panel'));
	api.Dialog.refreshAll();
	assert.equal(prefix.value, 'second unsaved prefix');
	assert.equal(settings.getLogging().consolePrefix, savedPrefix);
	api.Dialog.closeAll();
});

test('copy feedback follows the clipboard result and fallback outcome', async () => {
	for (const outcome of ['clipboard', 'fallback', 'failure']) {
		const { api, document, context } = loadUserscript();
		const manager = new api.BlockListManager({});
		const container = document.createElement('div');
		const stats = { items: [{ handle: '@alpha', outcome: 'failed' }] };
		manager._renderPairResultList(container, stats);
		let finish!: () => void;
		context.navigator.clipboard = { writeText: (value: string) => {
			assert.equal(value, '@alpha');
			return new Promise<void>((resolve, reject) => { finish = outcome === 'clipboard' ? resolve : reject; });
		} };
		document.execCommand = () => outcome === 'fallback';
		const button = (key: string) => {
			const match = container.querySelectorAll('button').find((item: any) => item.textContent === api.t(key));
			assert.ok(match);
			return match!;
		};
		button('pairResultCopyFailed').click();
		assert.equal(document.querySelector('.tm-toast'), null);
		finish();
		await new Promise(resolve => setTimeout(resolve, 0));
		assert.equal(document.querySelector('.tm-toast').textContent, outcome === 'failure' ? api.t('pairResultCopyError') : api.t('pairResultFailedCopied', 1));
		if (outcome === 'failure') {
			button('pairResultExportFailed').click();
			assert.equal(document.querySelector('.tm-dialog textarea').value, '@alpha');
		}
	}
});

test('block-list checkboxes identify the displayed rule after filtering and paging', () => {
	const { api, document } = loadUserscript();
	const app = new api.App();
	const id = 'UC12345678901234567890';
	app.storage.setAll([
		{ type: 'id', value: id }, { type: 'regex', value: '^@promo', flags: 'i' },
		...Array.from({ length: 110 }, (_: unknown, index: number) => ({ type: 'handle', value: '@user' + index }))
	]);
	app.manager.openList();
	const assertNames = () => {
		const rows = document.querySelector('.tm-block-list').children;
		assert.ok(rows.length);
		for (const row of rows) {
			assert.equal(row.querySelector('.tm-item-check').getAttribute('aria-label'), row.querySelector('.tm-block-label').textContent);
		}
	};
	assertNames();
	document.querySelector('[data-action="next-page"]').click();
	assertNames();
	for (const [type, name] of [['id', id], ['regex', '/^@promo/i']]) {
		const filter = document.querySelector('[data-manager-filter="type"]');
		filter.value = type;
		filter.dispatchEvent({ type: 'change' });
		assertNames();
		const checkbox = document.querySelector('.tm-item-check');
		assert.equal(checkbox.getAttribute('aria-label'), name);
		checkbox.focus();
		checkbox.checked = true;
		checkbox.dispatchEvent({ type: 'change' });
		assert.equal(app.manager._listViewState.selection.length, type === 'id' ? 1 : 2);
	}
});

test('downloaded JSON and text files restore the same rules and pairs as pasted backups', async () => {
	const source = loadUserscript();
	const original = new source.api.App();
	const id = 'UC12345678901234567890';
	original.storage.addHandle('@paired');
	original.storage.addId(id);
	original.storage.addHandle('@other');
	original.pairStore.upsertPair({ handle: '@paired', ucid: id });
	const files = original.manager._getExportPayload();
	for (const extension of ['json', 'text']) {
		for (const fromFile of [false, true]) {
			const { api, document } = loadUserscript();
			const app = new api.App();
			app.manager.importList();
			const dialog = document.querySelector('.tm-dialog');
			if (fromFile) {
				const input = dialog.querySelector('input');
				assert.ok(input);
				input.files = [{ name: extension === 'json' ? 'backup.json' : 'backup.txt', size: files[extension].length, text: async () => files[extension] }];
				input.dispatchEvent({ type: 'change' });
				await new Promise(resolve => setTimeout(resolve, 0));
				assert.equal(app.storage.all().length, 0);
			} else dialog.querySelector('textarea').value = files[extension];
			dialog.querySelector('button.primary').click();
			await new Promise(resolve => setTimeout(resolve, 0));
			assert.deepEqual(Array.from(app.storage.all(), (rule: any) => rule.value).sort(), ['@other', '@paired', id]);
			assert.equal(app.pairStore.getPair('@paired').ucid, id);
		}
	}
});

test('file import ignores stale reads and rejects oversized and malformed backups', async () => {
	const { api, document } = loadUserscript();
	const app = new api.App();
	app.storage.addHandle('@kept');
	app.manager.importList();
	const dialog = document.querySelector('.tm-dialog');
	const input = dialog.querySelector('input');
	assert.ok(input);
	const ta = dialog.querySelector('textarea');
	const choose = (file: any) => {
		input.files = file ? [file] : [];
		input.dispatchEvent({ type: 'change' });
	};
	const flush = () => new Promise(resolve => setTimeout(resolve, 0));
	let resolveOld!: (text: string) => void;
	const slow = { name: 'old.txt', size: 10, text: () => new Promise<string>(resolve => { resolveOld = resolve; }) };
	choose(slow);
	choose({ name: 'new.txt', size: 9, text: async () => '@new' });
	await flush();
	resolveOld('@obsolete');
	await flush();
	assert.equal(ta.value, '@new');
	choose(null);
	assert.equal(ta.value, '@new');
	let reads = 0;
	choose({ name: 'huge.txt', size: 1024 * 1024 + 1, text: async () => { reads++; return '@huge'; } });
	assert.equal(reads, 0);
	assert.equal(document.querySelector('.tm-toast').textContent, api.t('importTooLarge'));
	choose({ name: 'bad.json', size: 6, text: async () => '@wrong' });
	await flush();
	assert.equal(ta.value, '@new');
	assert.equal(document.querySelector('.tm-toast').textContent, api.t('blockListImportInvalid'));
	choose({ name: 'unreadable.txt', size: 10, text: async () => { throw new Error('unreadable'); } });
	await flush();
	assert.equal(ta.value, '@new');
	assert.equal(document.querySelector('.tm-toast').textContent, api.t('backupReadError'));
	choose(slow);
	ta.value = '@typed';
	ta.dispatchEvent({ type: 'input' });
	resolveOld('@stale');
	await flush();
	assert.equal(ta.value, '@typed');
	choose(slow);
	api.Dialog.closeAll();
	resolveOld('@closed');
	await flush();
	assert.deepEqual(Array.from(app.storage.all(), (rule: any) => rule.value), ['@kept']);
});
