import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';

test('timezone options search countries, cities, abbreviations, and current offsets', () => {
	const { api } = loadUserscript();
	const options = api.getTimezoneOptions('ko-kr', Date.UTC(2026, 0, 15));
	for (const query of ['대한민국', 'South Korea', 'Seoul', 'KST', 'UTC+09:00']) {
		assert.ok(api.filterTimezoneOptions(options, query).some((option: any) => option.value === 'Asia/Seoul'), query);
	}
	assert.equal(options.find((option: any) => option.value === 'Asia/Seoul').offset, 'UTC+09:00');
	assert.equal(options.find((option: any) => option.value === 'Asia/Kathmandu').offset, 'UTC+05:45');
	const countries = options.filter((option: any) => option.country).map((option: any) => option.country);
	assert.deepEqual(countries, countries.slice().sort((left: string, right: string) => left.localeCompare(right, 'ko-kr')));
	assert.ok(options.some((option: any) => option.value === 'system'));
	assert.ok(options.some((option: any) => option.value === 'userinput'));
	const summer = api.getTimezoneOptions('en-us', Date.UTC(2026, 6, 15));
	assert.equal(options.find((option: any) => option.value === 'Europe/Berlin').offset, 'UTC+01:00');
	assert.equal(summer.find((option: any) => option.value === 'Europe/Berlin').offset, 'UTC+02:00');
});

test('timezone picker supports keyboard selection, Escape, and translated search drafts', () => {
	const { api, document, setLang } = loadUserscript();
	const select = document.createElement('select');
	let changes = 0;
	const picker = api.createTimezonePicker(select, () => { changes += 1; picker.refresh(); });
	document.body.appendChild(picker.root);
	select.value = 'UTC'; picker.refresh();
	const trigger = picker.root.querySelector('button');
	const search = picker.root.querySelector('input');
	trigger.click();
	assert.equal(document.activeElement, search);
	search.value = 'South Korea Seoul'; search.dispatchEvent({ type: 'input' });
	picker.root.dispatchEvent({ type: 'keydown', key: 'ArrowDown', target: search, stopPropagation() {} });
	picker.root.dispatchEvent({ type: 'keydown', key: 'Enter', target: search, stopPropagation() {} });
	assert.equal(select.value, 'Asia/Seoul');
	assert.equal(changes, 1);
	assert.equal(document.activeElement, trigger);
	trigger.click();
	search.value = 'Korea'; search.dispatchEvent({ type: 'input' });
	picker.root.dispatchEvent({ type: 'keydown', key: 'ArrowUp', target: search, stopPropagation() {} });
	const rows = picker.root.querySelectorAll('[role="option"]');
	assert.equal(search.getAttribute('aria-activedescendant'), rows.at(-1).id);
	setLang('de-de'); picker.refresh();
	assert.equal(search.value, 'Korea');
	assert.equal(document.activeElement, search);
	picker.root.dispatchEvent({ type: 'keydown', key: 'Escape', target: search, stopPropagation() {} });
	assert.equal(picker.root.querySelector('.tm-timezone-panel').hidden, true);
	assert.equal(document.activeElement, trigger);
	assert.equal(changes, 1);
});

test('invalid custom timezone mode and draft survive settings refresh and language changes', () => {
	const { api, document, setLang } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const apiConfig = new api.ApiConfigStorage();
	const manager = new api.BlockListManager({ settings, storage, pairStore, apiConfig,
		logger: new api.Logger(settings), pairService: new api.PairService(storage, pairStore, apiConfig, settings),
		getLastPairRunResult: () => null, refreshAfterStorageChange() {} });
	manager.openSettings('logging');
	const picker = document.querySelector('.tm-timezone-picker');
	picker.querySelector('button').click();
	const search = picker.querySelector('input');
	search.value = api.t('consoleTimezoneUserInput'); search.dispatchEvent({ type: 'input' });
	picker.querySelector('[role="option"]').click();
	const select = document.querySelectorAll('select').find((item: any) => item.dataset.setting === 'console-log-timezone');
	const custom = document.querySelectorAll('input').find((item: any) => item.dataset.setting === 'console-log-timezone-custom');
	assert.ok(picker.querySelector('button').textContent.includes(api.t('consoleTimezoneUserInput')));
	custom.value = 'Invalid/Timezone'; custom.dispatchEvent({ type: 'input' }); custom.dispatchEvent({ type: 'change' });
	setLang('de-de'); api.Dialog.refreshAll();
	api.Dialog.refreshAll('storage');
	assert.equal(select.value, 'userinput');
	assert.equal(custom.value, 'Invalid/Timezone');
	assert.equal(custom.hidden, false);
	assert.equal(settings.getLogging().consoleTimeZone, 'system');
	assert.ok(picker.querySelector('button').textContent.includes(api.t('consoleTimezoneUserInput')));
	api.Dialog.closeAll();
});

test('settings format only the saved region until timezone search opens', () => {
	const { api, context, document, setLang } = loadUserscript();
	const app = new api.App();
	app.settings.setLogging({ consoleTimeZone: 'America/Toronto' });
	const zones = new Set<string>();
	context.Intl = Object.create(Intl);
	context.Intl.DateTimeFormat = new Proxy(Intl.DateTimeFormat, {
		construct(target, args) {
			if (args[1]?.timeZoneName) zones.add(args[1].timeZone);
			return Reflect.construct(target, args);
		}
	});
	let now = Date.UTC(2026, 0, 15);
	context.Date = class extends Date { static now() { return now; } };
	app.manager.openSettings('logging');
	const picker = document.querySelector('.tm-timezone-picker');
	const select = picker.querySelector('select');
	const trigger = picker.querySelector('button');
	assert.equal(select.value, 'America/Toronto');
	assert.match(trigger.textContent, /Toronto.*UTC-05:00/);
	assert.ok(zones.size <= 2, String(zones.size));
	assert.ok(!zones.has('Asia/Kathmandu'));
	trigger.click();
	assert.ok(zones.has('Asia/Kathmandu'));
	setLang('en');
	now = Date.UTC(2026, 6, 15);
	api.Dialog.refreshAll();
	const search = picker.querySelector('input');
	search.value = 'Canada Toronto';
	search.dispatchEvent({ type: 'input' });
	assert.match(picker.querySelector('[role="option"]').textContent, /Canada.*Toronto.*UTC-04:00/);
	assert.match(trigger.textContent, /Toronto.*UTC-04:00/);
	api.Dialog.closeAll();
});
