import test from 'node:test';
import { createManagerExport, parseManagerBackup, persistManagerBackup } from '../src/12c-manager-export.ts';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadUserscript } from './helpers/load-userscript.ts';

test('regex safety validation rejects catastrophic alternation pattern', () => {
	const { api } = loadUserscript();
	assert.equal(api.validateRegexSpec('(a|aa)+$'), null);
});

const unsafePatterns = [
	'^@((a+))+$',
	'^@a*a*a*a*a*a*b$',
	'^@(a|a(b)?)+$',
	'^@(?:a?){30}a{30}$',
	'^@(?:a{128}){128}$',
	'(a|aa){12}a{64}b',
	'(?:(a|aa)){12}a{64}b',
	'(?:a|aa){2,12}?a{64}b',
	'(?:a{1,2}){12}a{64}b',
	'^@(?=a+$)a+$',
	'^@(a+)\\1+$',
	'^@(?<name>a+)\\k<name>$',
	'^@a{1000000000}$'
];

test('regex safety rejects nested, sequential, and unsupported backtracking before execution', () => {
	const { api } = loadUserscript();
	for (const pattern of unsafePatterns) {
		assert.equal(api.validateRegexSpec(pattern), null, pattern);
		const rx = new RegExp(pattern);
		let executed = false;
		rx.test = () => { executed = true; return false; };
		assert.equal(api.safeRegexTest(rx, '@' + 'a'.repeat(100) + '!'), false);
		assert.equal(executed, false, pattern);
	}
});

test('regex safety preserves common handle patterns and escaped syntax', () => {
	const { api } = loadUserscript();
	const cases = [
		['^@promo', 'i', '@Promo123'],
		['^@(?:spam|promo)[0-9]{1,4}$', '', '@spam123'],
		['^@(?:ab)+$', '', '@abab'],
		['^@(?:ab){2}$', '', '@abab'],
		['^@(?:spam|promo)?$', '', '@spam'],
		['^@한글[0-9]+$', 'u', '@한글12'],
		['^@\\p{L}+$', 'u', '@한글'],
		['^@\\u{1F600}+$', 'u', '@😀😀'],
		['^@\\x61\\u0062\\d+$', '', '@ab12'],
		['^@\\(a\\+\\)\\{2\\}$', '', '@(a+){2}'],
		['^@[()+*?{}]+$', '', '@(+){?}'],
		['^@foo.*?bar$', '', '@foo123bar']
	];
	for (const [pattern, flags, target] of cases) {
		assert.ok(api.validateRegexSpec(pattern, flags), pattern);
		const rx = new RegExp(pattern, flags);
		assert.equal(api.safeRegexTest(rx, target), true, pattern);
		assert.equal(api.safeRegexTest(rx, '@!unrelated'), false, pattern);
	}
	const global = /^@foo/g;
	assert.equal(api.safeRegexTest(global, '@foo'), true);
	assert.equal(api.safeRegexTest(global, '@foo'), true);
});

test('unsafe regex rules are rejected on add, load, import normalization, and remote merge', () => {
	const items = unsafePatterns.map(value => ({ type: 'regex', value, flags: '' }));
	const safe = { type: 'regex', value: '^@safe', flags: 'i' };
	const { api } = loadUserscript({ gmStore: { blocked_v2: { version: 2, items: [...items, safe] } } });
	const invalidStorage = new api.StorageV2(new api.AppSettingsStorage());
	assert.equal(invalidStorage.getReadStatus().ok, false);
	const valid = loadUserscript({ gmStore: { blocked_v2: { version: 2, items: [safe] } } });
	const storage = new valid.api.StorageV2(new valid.api.AppSettingsStorage());
	const assertSafeOnly = () => assert.deepEqual(Array.from(storage.all(), (item: any) => ({ ...item })), [safe]);
	assertSafeOnly();
	for (const pattern of unsafePatterns) assert.equal(storage.addRegex(pattern), false);
	storage.setAll([...items, safe]);
	assertSafeOnly();
	storage.setAllLocal([...items, safe]);
	assertSafeOnly();
	storage.mergeRemote({ version: 2, items: [...items, safe], sync: { entries: {
		injected: { revision: { clock: Date.now() + 1000, writer: 'old-tab' }, item: items[0] }
	} } });
	assertSafeOnly();
});

test('invalid JSON is rejected while text imports skip unsafe regex', async () => {
	for (const json of [false, true]) {
		const { api, document } = loadUserscript();
		const storage = new api.StorageV2(new api.AppSettingsStorage());
		const manager = new api.BlockListManager({ storage, refreshAfterStorageChange: () => {} });
		const items = [
			{ type: 'regex', value: unsafePatterns[0], flags: '' },
			{ type: 'regex', value: '^@safe', flags: 'i' }
		];
		manager.importList();
		document.querySelector('textarea').value = json
			? JSON.stringify({ version: 2, items })
			: items.map(item => api.exportRegexLiteral(item)).join('\n');
		document.querySelectorAll('button').find((button: any) => button.textContent === api.t('importBtn')).click();
		await Promise.resolve();
		assert.deepEqual(Array.from(storage.all(), (item: any) => ({ ...item })), json ? [] : [items[1]]);
	}
});

test('comment matching and manager previews exclude unsafe stored regex', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const unsafe = { type: 'regex', value: unsafePatterns[0], flags: '' };
	const safe = { type: 'regex', value: '^@safe', flags: 'i' };
	const storage = { all: () => [unsafe, safe] };
	const hider = new api.CommentHider(storage, new api.PairMetaStorage(settings), settings);
	const manager = new api.BlockListManager({ storage });
	const comment = document.createElement('ytd-comment-renderer');
	const author = document.createElement('div');
	author.id = 'author-handle';
	author.textContent = '@' + 'a'.repeat(100) + '!';
	comment.appendChild(author);
	assert.equal(hider._regexes.length, 1);
	assert.equal(hider._matches(comment), false);
	assert.equal(manager._getRegexMatches(unsafe, [{ type: 'handle', value: author.textContent }]).length, 0);
	author.textContent = '@safe123';
	hider.invalidateNode(comment);
	assert.equal(hider._matches(comment), true);
	assert.equal(manager._getRegexMatches(safe, [{ type: 'handle', value: author.textContent }]).length, 1);
});

test('opening the manager never executes repeated alternatives against a large handle list', () => {
	const { api, context, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const handles = Array.from({ length: 90 }, (_: unknown, index: number) => ({ type: 'handle', value: '@' + 'a'.repeat(100) + index }));
	const unsafe = { type: 'regex', value: '(a|aa){12}a{64}b', flags: '' };
	storage.setAll(handles);
	// Exercise the manager's own validation even if an old caller supplies an unsafe rule.
	storage.all = () => [...handles, unsafe, { type: 'regex', value: '^@a', flags: '' }];
	context.unsafeRegexExecutions = 0;
	context.unsafeRegexSource = unsafe.value;
	vm.runInContext(`
		const nativeRegexTest = RegExp.prototype.test;
		RegExp.prototype.test = function(value) {
			if (this.source === unsafeRegexSource) {
				unsafeRegexExecutions += 1;
				return false;
			}
			return nativeRegexTest.call(this, value);
		};
	`, context);
	const manager = new api.BlockListManager({
		settings, storage, pairStore, apiConfig,
		pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null,
		refreshAfterStorageChange: () => {}
	});
	for (let run = 0; run < 2; run++) {
		manager.openList();
		assert.equal(context.unsafeRegexExecutions, 0);
		assert.equal(document.querySelectorAll('.tm-item-check').length, 92);
		assert.ok(document.querySelector('.tm-dialog').textContent.includes(api.t('regexMatchedCount', 90)));
		api.Dialog.closeAll();
	}
});

test('regex safety validation rejects invalid flag and length edges', () => {
	const { api } = loadUserscript();

	assert.equal(api.validateRegexSpec('@foo', 'ii'), null);
	assert.equal(api.validateRegexSpec('@foo', 'z'), null);
	assert.equal(api.validateRegexSpec('a'.repeat(257)), null);
	const valid = api.validateRegexSpec('@foo', 'i');
	assert.equal(valid.pattern, '@foo');
	assert.equal(valid.flags, 'i');
});

test('accepted patterns still match after RegExp.source expands their escaping', () => {
	const { api } = loadUserscript();
	const patterns = [
		'@a|' + '/'.repeat(252),
		'@a|' + '\n'.repeat(253),
		'@a|' + '\r'.repeat(253),
		'@a|' + '\u2028'.repeat(253),
		'@a|' + '\u2029'.repeat(253),
		String.raw`@a|\\` + '/'.repeat(251)
	];
	for (const pattern of patterns) {
		assert.ok(api.validateRegexSpec(pattern, 'g'));
		const rx = new RegExp(pattern, 'g');
		assert.ok(rx.source.length > 256);
		for (let run = 0; run < 2; run++) assert.equal(api.safeRegexTest(rx, '@a'), true, JSON.stringify(pattern));
		assert.equal(api.safeRegexTest(rx, '@b'), false);
	}
	assert.equal(api.validateRegexSpec('@a|' + '/'.repeat(254)), null);
	assert.equal(api.safeRegexTest(new RegExp('a'.repeat(257)), '@a'), false);
});

test('source escape normalization preserves literal backslashes and line terminators', () => {
	const { api } = loadUserscript();
	const cases = [
		[String.raw`^@\\n$`, '@\\n', '@\n'],
		[String.raw`^@\\r$`, '@\\r', '@\r'],
		[String.raw`^@\\u2028$`, '@\\u2028', '@\u2028'],
		[String.raw`^@\\u2029$`, '@\\u2029', '@\u2029'],
		[String.raw`^@\\/$`, '@\\/', '@/'],
		['^@[' + '/'.repeat(250) + ']$', '@/', '@\\'],
		['^@\n$', '@\n', '@n'],
		['^@\u2028$', '@\u2028', '@u2028']
	];
	for (const [pattern, match, miss] of cases) {
		const rx = new RegExp(pattern);
		assert.ok(api.validateRegexSpec(pattern));
		assert.equal(api.safeRegexTest(rx, match), true, pattern);
		assert.equal(api.safeRegexTest(rx, miss), false, pattern);
	}
});

test('long slash rules survive storage reload and block comments and manager matches', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pattern = '@a|' + '/'.repeat(252);
	assert.equal(storage.addRegex(pattern), true);
	const reloaded = new api.StorageV2(settings);
	assert.equal(reloaded.all()[0].value, pattern);
	const manager = new api.BlockListManager({ storage: reloaded });
	const matches = manager._getRegexMatches(reloaded.all()[0], [{ type: 'handle', value: '@a' }]);
	assert.equal(matches.length, 1);
	const hider = new api.CommentHider(reloaded, new api.PairMetaStorage(settings), settings);
	const comment = document.createElement('ytd-comment-renderer');
	const author = document.createElement('div');
	author.id = 'author-handle';
	author.textContent = '@a';
	comment.appendChild(author);
	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-hidden'), true);
});

test('exported regex literal parses back with original pattern and flags', () => {
	const { api } = loadUserscript();
	const literal = api.exportRegexLiteral({ type: 'regex', value: '^@foo/bar$', flags: 'i' });
	const parsed = api.parseRegexLiteral(literal);

	assert.equal(literal, '/^@foo\\/bar$/i');
	assert.equal(parsed.pattern, '^@foo/bar$');
	assert.equal(parsed.flags, 'i');
});

test('regex literal parser handles commas inside patterns', () => {
	const { api } = loadUserscript();
	const parsed = api.parseRegexLiteral('/^@foo,bar$/i');

	assert.equal(parsed.pattern, '^@foo,bar$');
	assert.equal(parsed.flags, 'i');
});

test('text imports still accept a regex after a comma-separated handle', () => {
	const { api } = loadUserscript();
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	storage.setAll(api.parseManagerImport('@alpha,/^@foo/i'));
	assert.deepEqual(Array.from(storage.all(), (item: any) => ({ ...item })), [
		{ type: 'handle', value: '@alpha' },
		{ type: 'regex', value: '^@foo', flags: 'i' }
	]);
});

test('text backups round-trip multiline regex with exact pattern and flags', () => {
	const { api } = loadUserscript();
	const storage = new api.StorageV2(new api.AppSettingsStorage());
	const rules = [
		{ type: 'regex' as const, value: 'first\r\nsecond/\u2028end\u2029', flags: 'i' },
		{ type: 'regex' as const, value: 'a'.repeat(255) + '\n', flags: '' },
		{ type: 'regex' as const, value: 'a\\\nb', flags: '' }
	];
	for (const rule of rules) assert.equal(storage.addRegex(rule.value, rule.flags), true);

	const lone = createManagerExport([rules[0]]).text;
	assert.equal(/[\r\n\u2028\u2029]/.test(lone), false);
	assert.deepEqual(Array.from(api.parseManagerImport(lone), (item: any) => ({ ...item })), [rules[0]]);
	const all = [{ type: 'handle' as const, value: '@alpha' }, ...rules, { type: 'regex' as const, value: '^@safe', flags: 'i' }];
	const mixed = createManagerExport(all).text;
	assert.equal(mixed.split('\n').length, all.length);
	storage.clear();
	storage.setAll(api.parseManagerImport(mixed));
	assert.deepEqual(Array.from(storage.all(), (item: any) => ({ ...item })), all);
});

test('rejects malformed or invalid JSON before applying any block-list rules', () => {
	const { api } = loadUserscript();
	for (const input of [
		'{"version":2,"items":[',
		'{"version":3,"items":[]}',
		'{"version":2,"items":[{"type":"handle","value":"@valid"},{"type":"id","value":"bad"}]}',
		'{"version":2,"items":[{"type":"regex","value":"(","flags":"i"}]}',
		'{"version":2,"items":[{"type":"regex","value":"ok","flags":1}]}',
		'{"handles":["@valid",null]}',
		'{"version":2,"items":[{"type":"handle","value":"@"}]}',
		'{"version":2,"items":[{"type":"handle","value":"@bad\\nvalue"}]}',
		'null', '[]'
	]) assert.throws(() => api.parseManagerImport(input));
	assert.equal(api.parseManagerImport('{"version":2,"items":[{"type":"handle","value":"@valid"}]}').length, 1);
	assert.equal(api.parseManagerImport('{"version":1,"handles":["@legacy"]}').length, 1);
	assert.equal(api.parseManagerImport('{"items":[{"type":"handle","value":"@legacy"}]}').length, 1);
});

test('JSON and text backups preserve paired rules as one record', () => {
	const items: any[] = [{ type: 'handle', value: '@one' }, { type: 'id', value: 'UC12345678901234567890' }, { type: 'handle', value: '@other' }];
	const pairs = [{ handle: '@one', ucid: 'UC12345678901234567890' }];
	const backup = createManagerExport(items, pairs);
	for (const content of [backup.json, backup.text]) {
		const parsed = parseManagerBackup(content);
		assert.deepEqual(parsed.pairs, pairs);
		assert.deepEqual(parsed.items, [{ type: 'handle', value: '@other' }]);
	}
});


test('pair backup conflict resolves both UCIDs and saves current handles', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const first = 'UC12345678901234567890';
	const second = 'UC09876543210987654321';
	app.storage.addHandle('@old');
	app.storage.addId(first);
	app.pairStore.upsertPair({ handle: '@old', ucid: first });
	const called: string[] = [];
	app.pairService.resolveUcidToHandle = async (id: string) => { called.push(id); return { ucid: id, handle: id === first ? '@first' : '@second', source: 'page' }; };
	await persistManagerBackup(app, { items: [], pairs: [{ handle: '@old', ucid: second }] });
	assert.deepEqual(new Set(called), new Set([first, second]));
	assert.equal(app.pairStore.getPair('@first').ucid, first);
	assert.equal(app.pairStore.getPair('@second').ucid, second);
	assert.equal(app.pairStore.getPair('@old'), null);
});

test('failed pair lookup leaves both stores unchanged', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	app.storage.addHandle('@old');
	app.storage.addId('UC12345678901234567890');
	app.pairStore.upsertPair({ handle: '@old', ucid: 'UC12345678901234567890' });
	const before = JSON.stringify([app.storage.all(), app.pairStore.allPairs()]);
	app.pairService.resolveUcidToHandle = async () => { throw new Error('offline'); };
	await assert.rejects(persistManagerBackup(app, { items: [], pairs: [{ handle: '@old', ucid: 'UC09876543210987654321' }] }));
	assert.equal(JSON.stringify([app.storage.all(), app.pairStore.allPairs()]), before);
});

test('a resolved handle cannot replace another pair in the same backup', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const first = 'UC12345678901234567890';
	const second = 'UC09876543210987654321';
	const third = 'UC12345678901234567891';
	app.storage.addHandle('@old');
	app.pairStore.upsertPair({ handle: '@old', ucid: first });
	app.pairService.resolveUcidToHandle = async (ucid: string) => ({ ucid, handle: ucid === first ? '@other' : '@second', source: 'page' });
	await assert.rejects(persistManagerBackup(app, { items: [], pairs: [
		{ handle: '@old', ucid: second }, { handle: '@other', ucid: third }
	] }), /Conflicting verified handles/);
	assert.equal(app.pairStore.getPair('@old').ucid, first);
	assert.equal(app.pairStore.getPair('@other'), null);
	assert.deepEqual(Array.from(app.storage.all(), (rule: any) => rule.value), ['@old']);
});

test('exact conflict resolution retains the existing pair’s differently spelled block rule under its new handle', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const first = 'UC12345678901234567890';
	const second = 'UC09876543210987654321';
	app.storage.addHandle('@old');
	app.pairStore.upsertPair({ handle: '@Old', ucid: first });
	app.pairService.resolveUcidToHandle = async (ucid: string) => ({ ucid, handle: ucid === first ? '@first' : '@second', source: 'page' });
	await persistManagerBackup(app, { items: [], pairs: [{ handle: '@Old', ucid: second }] });
	assert.ok(app.storage.all().some((rule: any) => rule.value === '@first'));
	assert.equal(app.storage.all().some((rule: any) => rule.value === '@old'), false);
});

test('import cannot claim another channel’s existing rule via a case alias', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const first = 'UC12345678901234567890';
	const second = 'UC09876543210987654321';
	const third = 'UC12345678901234567891';
	for (const [rule, handle, ucid] of [['@old', '@old', first], ['@occupied', '@Occupied', third]]) {
		app.storage.addHandle(rule);
		app.pairStore.upsertPair({ handle, ucid });
	}
	app.pairService.resolveUcidToHandle = async (ucid: string) => ({ ucid, handle: ucid === first ? '@occupied' : '@second', source: 'page' });
	for (const pair of [{ handle: '@old', ucid: second }, { handle: '@occupied', ucid: second },
		{ handle: '@Old', ruleHandle: '@old', ucid: second, idBlocked: false }]) {
		await assert.rejects(persistManagerBackup(app, { items: [], pairs: [pair] }), /Conflicting verified handles/);
		assert.equal(app.pairStore.getPair('@old').ucid, first);
		assert.equal(app.pairStore.getPair('@occupied').ucid, third);
	}
});

test('importing conflicting UCID does not activate an unblocked old pair', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const first = 'UC12345678901234567890';
	const second = 'UC09876543210987654321';
	app.pairStore.upsertPair({ handle: '@old', ucid: first });
	app.pairService.resolveUcidToHandle = async (id: string) => ({ ucid: id, handle: id === first ? '@first' : '@second', source: 'page' });
	await persistManagerBackup(app, { items: [], pairs: [{ handle: '@old', ucid: second }] });
	assert.equal(app.storage.all().some((item: any) => item.value === '@first' || item.value === first), false);
	assert.equal(app.storage.all().some((item: any) => item.value === '@second'), true);
});

test('import conflict skips lookup for an existing pair without a UCID', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const ucid = 'UC12345678901234567890';
	app.pairStore.upsertPair({ handle: '@old', ucid: '' });
	const calls: string[] = [];
	app.pairService.resolveUcidToHandle = async (id: string) => { calls.push(id); return { ucid: id, handle: '@new', source: 'page' }; };
	await persistManagerBackup(app, { items: [], pairs: [{ handle: '@old', ucid }] });
	assert.deepEqual(calls, [ucid]);
	assert.equal(app.pairStore.getPair('@new').ucid, ucid);
});

test('import aborts if rules change while resolving a conflicting UCID', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const ucid = 'UC12345678901234567890';
	app.pairStore.upsertPair({ handle: '@old', ucid });
	app.pairService.resolveUcidToHandle = async (id: string) => { app.storage.addHandle('@concurrent'); return { ucid: id, handle: '@new', source: 'page' }; };
	await assert.rejects(persistManagerBackup(app, { items: [], pairs: [{ handle: '@old', ucid: 'UC09876543210987654321' }] }));
	assert.equal(app.storage.all().some((item: any) => item.value === '@concurrent'), true);
	assert.equal(app.pairStore.getPair('@old').ucid, ucid);
});

test('a rejected pair write preserves the imported rules and retries pairing on restart', async () => {
	const { api, gmStore } = loadUserscript({ gmSetValue: (key: string, value: unknown) => {
		if (key === 'pair_meta_v1') throw new Error('quota');
		gmStore.set(key, value);
	} });
	const app = new api.App();
	app.storage.addHandle('@existing');
	await assert.rejects(persistManagerBackup(app, { items: [], pairs: [{ handle: '@new', ucid: 'UC12345678901234567890' }] }));
	assert.ok(app.storage.all().some((item: any) => item.value === '@new'));
	assert.equal(app.pairStore.getPair('@new'), null);
	const { api: reopened } = loadUserscript({ gmStore: Object.fromEntries(gmStore) });
	const reloaded = new reopened.App();
	assert.equal(reloaded.pairStore.getPair('@new')?.ucid, 'UC12345678901234567890');
});

test('cancellation stops remaining conflict lookups and preserves rules', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const controller = new AbortController();
	app.pairStore.upsertPair({ handle: '@old', ucid: 'UC12345678901234567890' });
	const calls: string[] = [];
	app.pairService.resolveUcidToHandle = async (id: string) => { calls.push(id); controller.abort(); return { ucid: id, handle: '@new', source: 'page' }; };
	await assert.rejects(persistManagerBackup(app, { items: [], pairs: [{ handle: '@old', ucid: 'UC09876543210987654321' }] }, () => true, controller.signal));
	assert.equal(calls.length, 1);
	assert.equal(app.storage.all().length, 0);
});

test('v3 backup restores case-distinct channel pairs offline', async () => {
	const first = 'UC12345678901234567890';
	const second = 'UC09876543210987654321';
	const pairs = [{ handle: '@Foo', ucid: first }, { handle: '@foo', ucid: second }];
	const backup = createManagerExport(pairs.flatMap(({ handle, ucid }) => [
		{ type: 'handle' as const, value: handle }, { type: 'id' as const, value: ucid }
	]), pairs);
	for (const text of [backup.json, backup.text]) {
		const { api, gmStore } = loadUserscript();
		const app = new api.App();
		assert.equal(app.settings.isHandleCaseSensitive(), false);
		app.pairService.resolveUcidToHandle = async () => { throw new Error('offline'); };
		assert.equal((await persistManagerBackup(app, parseManagerBackup(text))).ok, true);
		assert.equal((await persistManagerBackup(app, parseManagerBackup(text))).ok, true);
		const { api: reloadedApi } = loadUserscript({ gmStore: Object.fromEntries(gmStore) });
		const reloaded = new reloadedApi.App();
		reloaded.settings.setHandleCaseSensitive(true);
		assert.equal(reloaded.pairStore.getPair('@Foo').ucid, first);
		assert.equal(reloaded.pairStore.getPair('@foo').ucid, second);
		assert.deepEqual(Array.from(reloaded.storage.all(), (rule: any) => rule.value).sort(), ['@Foo', '@foo', second, first]);
	}
});

test('unpaired backup restores case variants even when case-insensitive matching is active', () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const items: any[] = [{ type: 'handle', value: '@Foo' }, { type: 'handle', value: '@foo' }];
	const backup = createManagerExport(items);
	const parsed = parseManagerBackup(backup.json);
	api.persistManagerImport(app.storage, parsed.items);
	app.settings.setHandleCaseSensitive(true);
	assert.deepEqual(Array.from(app.storage.all(), (item: any) => item.value).sort(), ['@Foo', '@foo']);
});

test('backup retains pair links without activating an unblocked side', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const uid = 'UC12345678901234567890';
	const payload = createManagerExport([{ type: 'handle', value: '@one' }], [{ handle: '@one', ucid: uid }]);
	for (const text of [payload.json, payload.text]) {
		const backup = parseManagerBackup(text);
		assert.equal(backup.pairs[0].idBlocked, false);
		await persistManagerBackup(app, backup);
		assert.equal(app.pairStore.getPair('@one').ucid, uid);
		assert.equal(app.storage.all().some((item: any) => item.type === 'id'), false);
	}
});

test('a UCID-only paired rule restores without adding the handle rule', async () => {
	const { api } = loadUserscript();
	const app = new api.App();
	const uid = 'UC12345678901234567890';
	const payload = createManagerExport([{ type: 'id', value: uid }], [{ handle: '@one', ucid: uid }]);
	for (const text of [payload.json, payload.text]) {
		const backup = parseManagerBackup(text);
		assert.equal(backup.pairs[0].handleBlocked, false);
		await persistManagerBackup(app, backup);
		assert.equal(app.pairStore.getPair('@one').ucid, uid);
		assert.equal(app.storage.all().some((item: any) => item.type === 'handle'), false);
	}
});

test('shared UCID backups preserve separate pair links and their block states', async () => {
	const uid = 'UC12345678901234567890';
	const original = createManagerExport([{ type: 'handle', value: '@one' }, { type: 'id', value: uid }], [{ handle: '@one', ucid: uid }, { handle: '@other', ucid: uid }]);
	for (const text of [original.json, original.text]) {
		const { api } = loadUserscript();
		const app = new api.App();
		app.pairService.resolveUcidToHandle = async () => { throw new Error('unexpected lookup'); };
		await persistManagerBackup(app, parseManagerBackup(text));
		assert.equal(app.pairStore.getPair('@one').ucid, uid);
		assert.equal(app.pairStore.getPair('@other').ucid, uid);
		assert.equal(app.storage.all().some((item: any) => item.value === '@one'), true);
		assert.equal(app.storage.all().some((item: any) => item.value === '@other'), false);
	}
});

test('paired backup restores distinct case spellings of the rule and pair', async () => {
	const uid = 'UC12345678901234567890';
	const original = createManagerExport([{ type: 'handle', value: '@Foo' }, { type: 'id', value: uid }], [{ handle: '@foo', ruleHandle: '@Foo', ucid: uid }]);
	for (const text of [original.json, original.text]) {
		const { api } = loadUserscript();
		const app = new api.App();
		await persistManagerBackup(app, parseManagerBackup(text));
		app.settings.setHandleCaseSensitive(true);
		assert.ok(app.storage.all().some((item: any) => item.value === '@Foo'));
		assert.equal(app.pairStore.getPair('@foo').ucid, uid);
		assert.equal(app.pairStore.getPair('@Foo'), null);
	}
});

test('unpaired and empty block-list exports use the v3 format', () => {
	for (const items of [[], [{ type: 'handle' as const, value: '@alpha' }]]) {
		const exported = createManagerExport(items);
		const parsed = JSON.parse(exported.json);
		assert.equal(parsed.version, 3);
		assert.deepEqual(parsed.pairs, []);
		assert.deepEqual(parseManagerBackup(exported.json).items, items);
	}
});
