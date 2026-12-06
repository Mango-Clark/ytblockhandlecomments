import { getLang, t } from './02-utils-i18n.ts';
import { TIMEZONE_COUNTRIES } from './16a-timezone-data.ts';

type TimezoneOption = { value: string; label: string; offset: string; search: string; country: string };
const ABBREVIATIONS: Record<string, string> = {
	'Asia/Seoul': 'KST', 'Asia/Tokyo': 'JST', 'Asia/Shanghai': 'CST', 'Asia/Taipei': 'CST',
	'Asia/Kolkata': 'IST', 'Asia/Calcutta': 'IST', 'Europe/Berlin': 'CET CEST',
	'Europe/Paris': 'CET CEST', 'Europe/London': 'GMT BST', 'America/New_York': 'EST EDT',
	'America/Los_Angeles': 'PST PDT', 'America/Chicago': 'CST CDT', 'America/Denver': 'MST MDT',
	'Australia/Sydney': 'AEST AEDT', 'Pacific/Auckland': 'NZST NZDT'
};
const normalizeSearch = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\s_:]/g, '');

export function getTimezoneOptions(locale = getLang(), at = Date.now(), only?: string): TimezoneOption[] {
	const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([locale], { type: 'region' }) : null;
	const english = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
	const date = new Date(at);
	const make = (value: string, label: string, zone: string, country = '', extra = ''): TimezoneOption | null => {
		try {
			const offset = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(date)
				.find(part => part.type === 'timeZoneName')?.value.replace(/^GMT/, 'UTC') || 'UTC';
			const abbreviation = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'short' }).formatToParts(date)
				.find(part => part.type === 'timeZoneName')?.value || '';
			return { value, label, offset, country, search: normalizeSearch([value, label, offset, abbreviation, extra].join(' ')) };
		} catch { return null; }
	};
	const regions: TimezoneOption[] = [];
	for (const line of TIMEZONE_COUNTRIES.trim().split(/\r?\n/)) {
		if (only !== undefined && !line.startsWith(only + ' ')) continue;
		const [zone, code] = line.split(' ');
		const country = names?.of(code) || code;
		const option = make(zone, `${country} · ${zone.replaceAll('_', ' ')}`, zone, country, `${code} ${english?.of(code) || code} ${ABBREVIATIONS[zone] || ''}`);
		if (option) regions.push(option);
	}
	regions.sort((left, right) => left.country.localeCompare(right.country, locale) || left.value.localeCompare(right.value));
	const options: TimezoneOption[] = [];
	const include = (value: string) => only === undefined || only === value;
	if (include('system')) {
		const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
		const system = make('system', `${t('consoleTimezoneSystem')} · ${zone}`, zone);
		if (system) options.push(system);
	}
	if (include('UTC')) {
		const utc = make('UTC', 'UTC', 'UTC', '', 'GMT Coordinated Universal Time');
		if (utc) options.push(utc);
	}
	options.push(...regions);
	for (let hour = -12; hour <= 14; hour++) {
		const offset = `${hour < 0 ? '-' : '+'}${String(Math.abs(hour)).padStart(2, '0')}:00`;
		const value = 'offset:' + offset;
		if (include(value)) options.push({ value, label: `UTC${offset}`, offset: `UTC${offset}`, country: '', search: normalizeSearch(`UTC${offset} GMT${offset}`) });
	}
	if (include('userinput')) options.push({ value: 'userinput', label: t('consoleTimezoneUserInput'), offset: '', country: '', search: normalizeSearch(t('consoleTimezoneUserInput')) });
	return options;
}

export const filterTimezoneOptions = (options: TimezoneOption[], query: string) => {
	const terms = query.trim().split(/\s+/).map(normalizeSearch).filter(Boolean);
	return options.filter(option => terms.every(term => option.search.includes(term)));
};

let pickerId = 0;
export function createTimezonePicker(select: HTMLSelectElement, onChange: () => void) {
	const root = document.createElement('div');
	root.className = 'tm-timezone-picker';
	const trigger = Object.assign(document.createElement('button'), { type: 'button', className: 'secondary' });
	trigger.setAttribute('aria-haspopup', 'listbox');
	const panel = document.createElement('div');
	panel.className = 'tm-timezone-panel';
	panel.hidden = true;
	const search = Object.assign(document.createElement('input'), { type: 'search' });
	search.dataset.setting = 'console-log-timezone-search';
	search.setAttribute('role', 'combobox');
	search.setAttribute('aria-autocomplete', 'list');
	const list = document.createElement('div');
	list.className = 'tm-timezone-list';
	list.id = `tm-timezones-${++pickerId}`;
	list.setAttribute('role', 'listbox');
	search.setAttribute('aria-controls', list.id);
	trigger.setAttribute('aria-controls', list.id);
	panel.append(search, list);
	select.hidden = true;
	root.append(select, trigger, panel);
	let options: TimezoneOption[] = [];
	let cacheKey = '';
	let selectedKey = '';
	let selected: TimezoneOption | undefined;
	const currentKey = () => `${getLang()}:${Math.floor(Date.now() / 60000)}`;
	const selectedOption = (value: string) => {
		const stamp = currentKey();
		if (cacheKey === stamp) return options.find(option => option.value === value);
		const key = stamp + ':' + value;
		if (key !== selectedKey) {
			selected = getTimezoneOptions(getLang(), Date.now(), value)[0];
			selectedKey = key;
		}
		return selected;
	};
	const setSavedValue = (value: string) => {
		if (!Array.from(select.options).some(option => option.value === value)) {
			const option = selectedOption(value);
			if (!option) { select.value = 'userinput'; return; }
			select.appendChild(Object.assign(document.createElement('option'), { value, textContent: option.label }));
		}
		select.value = value;
	};
	let active = -1;
	let visible: TimezoneOption[] = [];
	const setOpen = (open: boolean) => {
		panel.hidden = !open;
		trigger.setAttribute('aria-expanded', String(open));
		search.setAttribute('aria-expanded', String(open));
		if (open) search.focus();
	};
	const choose = (option: TimezoneOption) => {
		select.value = option.value;
		setOpen(false);
		onChange();
		refresh();
		trigger.focus();
	};
	const markActive = () => {
		Array.from(list.children).forEach((row, index) => row.classList.toggle('tm-timezone-active', index === active));
		if (active < 0) search.removeAttribute('aria-activedescendant');
		else {
			search.setAttribute('aria-activedescendant', `${list.id}-${active}`);
			(list.children[active] as HTMLElement)?.scrollIntoView?.({ block: 'nearest' });
		}
	};
	const render = () => {
		visible = filterTimezoneOptions(options, search.value);
		active = -1;
		search.removeAttribute('aria-activedescendant');
		list.replaceChildren(...visible.map((option, index) => {
			const row = Object.assign(document.createElement('button'), { type: 'button', tabIndex: -1, id: `${list.id}-${index}` });
			row.setAttribute('role', 'option');
			row.setAttribute('aria-selected', String(option.value === select.value));
			const text = Object.assign(document.createElement('span'), { textContent: option.label });
			const offset = Object.assign(document.createElement('span'), { className: 'tm-timezone-offset', textContent: option.offset });
			row.append(text, offset);
			row.addEventListener('click', () => choose(option));
			return row;
		}));
		if (!visible.length) list.textContent = t('timezoneNoResults');
	};
	const refresh = () => {
		const nextKey = currentKey();
		if (!panel.hidden && nextKey !== cacheKey) {
			options = getTimezoneOptions();
			cacheKey = nextKey;
			const known = new Set(Array.from(select.options, (option: HTMLOptionElement) => option.value));
			for (const option of options) if (!known.has(option.value)) select.appendChild(Object.assign(document.createElement('option'), { value: option.value, textContent: option.label }));
		}
		const current = selectedOption(select.value);
		trigger.textContent = current ? `${current.label}${current.offset ? ' · ' + current.offset : ''}` : select.value;
		trigger.setAttribute('aria-label', t('consoleTimezoneLabel') + ': ' + trigger.textContent);
		search.placeholder = t('timezoneSearch');
		search.setAttribute('aria-label', t('timezoneSearch'));
		if (!panel.hidden) render();
	};
	trigger.addEventListener('click', () => { setOpen(Boolean(panel.hidden)); refresh(); });
	search.addEventListener('input', render);
	root.addEventListener('focusout', event => { if (!root.contains(event.relatedTarget as Node | null)) setOpen(false); });
	root.addEventListener('keydown', event => {
		if (event.key === 'Enter') event.stopPropagation();
		if (panel.hidden) return;
		if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.focus(); }
		if (event.target !== search) return;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault(); event.stopPropagation();
			if (!visible.length) return;
			active = active < 0 ? (event.key === 'ArrowDown' ? 0 : visible.length - 1) : (active + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length;
			markActive();
		}
		if (event.key === 'Enter' && visible.length) { event.preventDefault(); choose(visible[Math.max(0, active)]); }
	});
	setOpen(false);
	refresh();
	return { root, refresh, setSavedValue };
}
