import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';

test('blocked channel rows explain recorded pair states without changing their data', () => {
	const { api, document, setLang, context } = loadUserscript();
	context.fetch = () => { throw new Error('Rendering must not resolve channels'); };
	const records = [
		{ code: 'stale', pair: { ucid: 'UC1234567890', verifiedAt: 1000 }, reason: 'pairStateStaleReason' },
		{ code: 'mismatch', pair: { ucid: 'UC1234567890', lastResolvedUcid: 'UC0987654321' }, reason: 'pairStateMismatchIdsReason' },
		{ code: 'mismatch', pair: { ucid: 'UC1234567890', lastResolvedUcid: 'UC1234567890' }, reason: 'pairStateMismatchStoredReason', unknown: true },
		{ code: 'unverified', pair: { ucid: '', verifiedAt: 1000 }, reason: 'pairStateMissingUcidReason' },
		{ code: 'unverified', pair: { ucid: 'UC1234567890', verifiedAt: null }, reason: 'pairStateMissingTimeReason' },
		{ code: 'unverified', pair: { ucid: 'UC1234567890', verifiedAt: 1000 }, reason: 'pairStateUnverifiedStoredReason', unknown: true },
		{ code: 'unverified', pair: { ucid: 'UC1234567890', verifiedAt: 1000, lastError: '<img src=x onerror=alert(1)>' }, reason: 'pairStateUnverifiedStoredReason', unknown: true },
		{ code: 'paired', pair: { ucid: 'UC1234567890', verifiedAt: 1000 }, reason: '' },
		{ code: 'handle-only', pair: null, reason: '' },
		{ code: 'mismatch', pair: { ucid: 'UC1234567890', lastError: 'later network failure' }, reason: 'pairStateMismatchStoredReason', unknown: true },
		{ code: 'unverified', pair: { ucid: 'UC1234567890', verifiedAt: 0 }, reason: 'pairStateMissingTimeReason' }
	];
	const items = records.map((_, index) => ({ type: 'handle', value: `@channel${index}` }));
	const before = JSON.stringify(records);
	const selection = new Set(['h:@channel0']);
	const rowContext = {
		state: { selection, rowRefs: new Map() },
		viewState: { blockedIds: new Set(['UC1234567890']) },
		pairBusy: false,
		getPairStatus: (handle: string) => records[Number(handle.replace('@channel', ''))],
		formatDate: (value: number) => `DATE:${value}`,
		makeBadge: (code: string) => Object.assign(document.createElement('span'), { textContent: code }),
		createMetaLine: (text: string) => Object.assign(document.createElement('div'), { textContent: text })
	};
	for (const language of ['ko', 'en', 'de-de']) {
		setLang(language);
		const rows = api.renderManagerListRows(items, rowContext);
		for (const [index, record] of records.entries()) {
			const reason = rows[index].querySelector('.tm-pair-state-reason');
			if (!record.reason) { assert.equal(reason, null); continue; }
			assert.ok(reason.textContent.includes(api.t(record.reason, 7)), `${language}/${record.reason}`);
			assert.equal(reason.textContent.includes(api.t('pairStateReasonUnavailable')), !!record.unknown);
		}
		assert.ok(rows[0].textContent.includes('DATE:1000'));
		assert.ok(rows[1].textContent.includes('UC1234567890'));
		assert.ok(rows[1].textContent.includes('UC0987654321'));
		assert.ok(rows[6].textContent.includes('<img src=x onerror=alert(1)>'));
		assert.equal(rows[6].querySelector('img'), null);
		assert.equal(rows[0].querySelector('input').checked, true);
		assert.equal(selection.size, 1);
		assert.equal(JSON.stringify(records), before);
	}
});
