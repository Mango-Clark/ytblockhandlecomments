import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';

function createBlockedComment(document: any, handle = '@alpha', ucid = '') {
	const comment = document.createElement('ytd-comment-renderer');
	const author = document.createElement('div');
	author.id = 'author-text';
	const span = document.createElement('span');
	span.textContent = handle;
	const dislike = document.createElement('button');
	dislike.setAttribute('aria-label', 'Dislike');

	author.appendChild(span);
	if (ucid) {
		const channel = document.createElement('a');
		channel.setAttribute('href', `/channel/${ucid}`);
		author.appendChild(channel);
	}
	comment.append(author, dislike);
	return { comment, dislike };
}

function createCommentThread(document: any) {
	const thread = document.createElement('ytd-comment-thread-renderer');
	const top = createBlockedComment(document, '@blocked');
	const reply = createBlockedComment(document, '@reply');

	thread.append(top.comment, reply.comment);
	document.body.appendChild(thread);
	thread.isConnected = true;
	return { thread, top, reply };
}

test('channel ID extraction supports links and stable attribute fallbacks', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const linkComment = createBlockedComment(document, '@alpha', 'UC1234567890').comment;
	assert.equal(hider._getMeta(linkComment).id, 'UC1234567890');

	const attributeComment = createBlockedComment(document, '@beta').comment;
	const author = attributeComment.querySelector('#author-text');
	author.setAttribute('data-channel-id', 'UC0987654321');
	assert.equal(hider._getMeta(attributeComment).id, 'UC0987654321');

	const nestedComment = createBlockedComment(document, '@nested').comment;
	nestedComment.querySelector('#author-text > span').setAttribute('channel-id', 'UC1122334455');
	assert.equal(hider._getMeta(nestedComment).id, 'UC1122334455');
});

test('comment body and reply identities cannot trigger a block or dislike for the parent', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	settings.setDislikeMode('always');
	pairStore.setUcidDetectionEnabled(true);
	storage.addHandle('@mentioned');
	storage.addId('UC1234567890');
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment, dislike } = createBlockedComment(document, 'Display name');
	const content = document.createElement('div');
	content.id = 'content-text';
	content.setAttribute('data-channel-id', 'UC1234567890');
	const handleLink = document.createElement('a');
	handleLink.setAttribute('href', '/@mentioned');
	const channelLink = document.createElement('a');
	channelLink.setAttribute('href', '/channel/UC1234567890');
	content.append(handleLink, channelLink);
	comment.append(content, createBlockedComment(document, '@mentioned', 'UC1234567890').comment);
	let clicks = 0;
	dislike.addEventListener('click', () => { clicks += 1; });

	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-hidden'), false);
	settings.setBlockMatchMode('pair');
	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-hidden'), false);
	assert.equal(clicks, 0);
});

test('a current author badge takes precedence over recycled hidden author text', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const hider = new api.CommentHider(storage, new api.PairMetaStorage(settings), settings);
	const { comment } = createBlockedComment(document, '@previous');
	comment.querySelector('#author-text').setAttribute('hidden', '');
	const badge = document.createElement('span');
	badge.id = 'author-comment-badge';
	badge.textContent = '@current';
	comment.append(badge);

	storage.addHandle('@previous');
	hider.rebuildLookup();
	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-hidden'), false);
	storage.addHandle('@current');
	hider.rebuildLookup();
	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-hidden'), true);
});

test('pair mode ignores stale UCID metadata when the visible author badge changes', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	settings.setBlockMatchMode('pair');
	settings.setDislikeMode('always');
	pairStore.setUcidDetectionEnabled(true);
	storage.addId('UC1234567890');
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment, dislike } = createBlockedComment(document, '@previous', 'UC1234567890');
	comment.querySelector('#author-text').setAttribute('hidden', '');
	comment.setAttribute('data-channel-id', 'UC1234567890');
	const badge = document.createElement('span');
	badge.id = 'author-comment-badge';
	badge.textContent = '@current';
	comment.append(badge);
	let clicks = 0;
	dislike.addEventListener('click', () => { clicks += 1; });

	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-hidden'), false);
	assert.equal(clicks, 0);

	badge.setAttribute('data-channel-id', 'UC0987654321');
	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-hidden'), false);
	assert.equal(clicks, 0);
	storage.addId('UC0987654321');
	hider.rebuildLookup();
	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-hidden'), true);
	assert.equal(clicks, 1);
});

test('pair-mode diagnostics count comments with a handle but no channel ID', () => {
	const { api, document, context } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	settings.setBlockMatchMode('pair');
	pairStore.setUcidDetectionEnabled(true);
	const hider = new api.CommentHider(storage, pairStore, settings);

	hider.applyHide(createBlockedComment(document, '@missing').comment);
	assert.equal(context.__ytCommentBlockerPerf.missingChannelIds, 1);
});

test('default dislike mode hides without auto dislike', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment, dislike } = createBlockedComment(document);
	let clicks = 0;

	dislike.addEventListener('click', () => { clicks += 1; });
	storage.addHandle('@alpha');
	hider.rebuildLookup();

	hider.applyHide(comment);
	assert.equal(clicks, 0);
	assert.equal(comment.classList.contains('tm-hidden'), true);
	assert.equal(settings.getDislikeMode(), 'none');
});

test('new-hidden dislike mode dislikes once before hiding', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment, dislike } = createBlockedComment(document);
	let clicks = 0;

	dislike.addEventListener('click', () => { clicks += 1; });
	settings.setDislikeMode('new-hidden');
	storage.addHandle('@alpha');
	hider.rebuildLookup();

	hider.applyHide(comment);
	assert.equal(clicks, 1);
	assert.equal(comment.classList.contains('tm-hidden'), true);

	hider.applyHide(comment);
	assert.equal(clicks, 1);
});

test('dislike mode can disable auto dislike', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment, dislike } = createBlockedComment(document);
	let clicks = 0;

	dislike.addEventListener('click', () => { clicks += 1; });
	settings.setDislikeMode('none');
	storage.addHandle('@alpha');
	hider.rebuildLookup();

	hider.applyHide(comment);

	assert.equal(clicks, 0);
	assert.equal(comment.classList.contains('tm-hidden'), true);
});

test('always dislike mode tries hidden comments once', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment, dislike } = createBlockedComment(document);
	let clicks = 0;

	dislike.addEventListener('click', () => { clicks += 1; });
	settings.setDislikeMode('none');
	storage.addHandle('@alpha');
	hider.rebuildLookup();
	hider.applyHide(comment);

	settings.setDislikeMode('always');
	hider.applyHide(comment);
	hider.applyHide(comment);

	assert.equal(clicks, 1);
	assert.equal(comment.classList.contains('tm-hidden'), true);
});

test('already disliked comments are hidden without toggling dislike off', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment, dislike } = createBlockedComment(document);
	let clicks = 0;

	dislike.setAttribute('aria-pressed', 'true');
	dislike.addEventListener('click', () => { clicks += 1; });
	storage.addHandle('@alpha');
	hider.rebuildLookup();

	hider.applyHide(comment);

	assert.equal(clicks, 0);
	assert.equal(comment.classList.contains('tm-hidden'), true);
});

test('thread refresh hides only matching comment node', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { thread, top, reply } = createCommentThread(document);

	storage.addHandle('@blocked');
	hider.rebuildLookup();

	hider.refreshNodes([thread]);
	hider._io.trigger();

	assert.equal(thread.classList.contains('tm-hidden'), false);
	assert.equal(top.comment.classList.contains('tm-hidden'), true);
	assert.equal(reply.comment.classList.contains('tm-hidden'), false);
});

test('large comment sets defer work until intersection without duplicate observation', () => {
	const { api, document, context } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const host = document.createElement('div');
	for (let index = 0; index < 500; index += 1) host.appendChild(createBlockedComment(document, `@user${index}`).comment);
	document.body.appendChild(host);

	hider.doRefresh(host);
	hider.doRefresh(host);
	assert.equal(hider._io.observeCalls.length, 500);
	assert.equal(context.__ytCommentBlockerPerf.scannedNodes, 0);
	hider._io.trigger();
	assert.equal(context.__ytCommentBlockerPerf.scannedNodes, 500);
});

test('hidden comments are restored after their rule is removed offscreen', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment } = createBlockedComment(document);
	document.body.appendChild(comment);
	storage.addHandle('@alpha');
	hider.rebuildLookup();

	hider.doRefresh(comment);
	hider._io.trigger([{ target: comment, isIntersecting: true }]);
	assert.equal(comment.classList.contains('tm-hidden'), true);
	hider._io.trigger([{ target: comment, isIntersecting: false }]);
	storage.remove({ type: 'handle', value: '@alpha' });
	hider.rebuildLookup();
	hider.doRefresh(comment);

	assert.equal(comment.classList.contains('tm-hidden'), false);
});

test('late intersection entries ignore unobserved comments', () => {
	const { api, document, context } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment } = createBlockedComment(document);
	document.body.appendChild(comment);
	storage.addHandle('@alpha');
	hider.rebuildLookup();

	hider.doRefresh(comment);
	hider.unobserveNodes([comment]);
	hider._io.trigger([{ target: comment, isIntersecting: true }]);

	assert.equal(comment.classList.contains('tm-hidden'), false);
	assert.equal(context.__ytCommentBlockerPerf.scannedNodes, 0);
});

test('late intersection entries ignore comments in detached subtrees', () => {
	const { api, document, context } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const wrapper = document.createElement('div');
	const { comment } = createBlockedComment(document);
	wrapper.appendChild(comment);
	document.body.appendChild(wrapper);
	storage.addHandle('@alpha');
	hider.rebuildLookup();

	hider.doRefresh(wrapper);
	wrapper.remove();
	hider._io.trigger([{ target: comment, isIntersecting: true }]);

	assert.equal(comment.parentNode, wrapper);
	assert.equal(comment.classList.contains('tm-hidden'), false);
	assert.equal(context.__ytCommentBlockerPerf.scannedNodes, 0);
});

test('display-only settings do not invalidate matcher configuration', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment } = createBlockedComment(document);
	const originalRebuild = hider.rebuildLookup.bind(hider);
	let rebuilds = 0;
	hider.rebuildLookup = () => { rebuilds += 1; return originalRebuild(); };

	settings.setFontSizeLevel(4);
	hider.applyHide(comment);
	assert.equal(rebuilds, 0);

	settings.setCommentBlockMode('placeholder');
	hider.applyHide(comment);
	assert.equal(rebuilds, 1);
});

test('placeholder mode replaces blocked comment without hiding node', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment } = createBlockedComment(document);

	settings.setCommentBlockMode('placeholder');
	storage.addHandle('@alpha');
	hider.rebuildLookup();

	hider.applyHide(comment);

	assert.equal(comment.classList.contains('tm-hidden'), false);
	assert.equal(comment.classList.contains('tm-block-placeholder-mode'), true);
	assert.equal(comment.querySelector('.tm-block-placeholder').textContent, '차단되었습니다');
});

test('placeholder reveal mode toggles revealed state', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment } = createBlockedComment(document);

	settings.setCommentBlockMode('placeholder-reveal');
	storage.addHandle('@alpha');
	hider.rebuildLookup();

	hider.applyHide(comment);
	const placeholder = comment.querySelector('.tm-block-placeholder');
	placeholder.click();

	assert.equal(placeholder.tagName.toLowerCase(), 'button');
	assert.equal(comment.classList.contains('tm-block-revealed'), true);
	assert.equal(placeholder.textContent, api.t('blockedCommentRestore'));
	placeholder.click();
	assert.equal(comment.classList.contains('tm-block-revealed'), false);
	assert.equal(placeholder.textContent, api.t('blockedCommentReveal'));
	placeholder.click();
	assert.equal(comment.classList.contains('tm-block-revealed'), true);
	settings.setCommentBlockMode('placeholder');
	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-block-revealed'), false);
	assert.equal(comment.querySelector('.tm-block-placeholder').tagName.toLowerCase(), 'div');
	settings.setCommentBlockMode('placeholder-reveal');
	hider.applyHide(comment);
	assert.equal(comment.querySelector('.tm-block-placeholder').textContent, api.t('blockedCommentReveal'));
});

test('recycled blocked comments do not inherit the reveal state', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	settings.setCommentBlockMode('placeholder-reveal');
	storage.addHandle('@alpha');
	storage.addHandle('@beta');
	const hider = new api.CommentHider(storage, new api.PairMetaStorage(settings), settings);
	const { comment } = createBlockedComment(document);

	hider.applyHide(comment);
	comment.querySelector('.tm-block-placeholder').click();
	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-block-revealed'), true);

	comment.querySelector('#author-text > span').textContent = '@beta';
	hider.applyHide(comment);
	assert.equal(comment.classList.contains('tm-block-placeholder-mode'), true);
	assert.equal(comment.classList.contains('tm-block-revealed'), false);
	comment.querySelector('.tm-block-placeholder').click();
	assert.equal(comment.classList.contains('tm-block-revealed'), true);
});

test('pair match mode uses UCID rules instead of handle rules', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment } = createBlockedComment(document, '@alpha', 'UC1234567890');

	storage.addHandle('@alpha');
	storage.addId('UC1234567890');
	pairStore.setUcidDetectionEnabled(true);
	settings.setBlockMatchMode('pair');
	hider.rebuildLookup();
	hider.applyHide(comment);

	assert.equal(comment.classList.contains('tm-hidden'), true);

	const { comment: handleOnlyComment } = createBlockedComment(document, '@alpha', 'UC0987654321');
	hider.applyHide(handleOnlyComment);
	assert.equal(handleOnlyComment.classList.contains('tm-hidden'), false);
});

test('regex auto-add saves precise matches as one work-batch update and retries failed writes', () => {
	const { api, context, document } = loadUserscript();
	context.IntersectionObserver = undefined;
	context.performance = { now: () => 0 };
	const settings = new api.AppSettingsStorage();
	settings.setAutoAddRegexHandlesEnabled(true);
	settings.setBlockMatchMode('pair');
	const storage = new api.StorageV2(settings);
	storage.addRegex('^@promo');
	const originalSet = storage._setGM.bind(storage);
	let writes = 0;
	storage._setGM = (key: string, value: any) => {
		if (key === 'blocked_v3' && value.bridge.pending && ++writes === 1) return false;
		return originalSet(key, value);
	};
	const hider = new api.CommentHider(storage, new api.PairMetaStorage(settings), settings);
	const host = document.createElement('div');
	for (let i = 0; i < 12; i++) host.append(createBlockedComment(document, '@promo' + i).comment);
	host.append(createBlockedComment(document, '@PROMO0').comment);
	document.body.append(host);

	hider.doRefresh(host);
	assert.equal(writes, 1);
	assert.equal(storage.all().length, 1);
	assert.equal(hider._metrics.autoAddedRegexHandles, 0);
	hider.doRefresh(host);
	assert.equal(writes, 2);
	assert.equal(storage.all().length, 13);
	assert.equal(hider._metrics.autoAddedRegexHandles, 12);
	hider.doRefresh(host);
	assert.equal(writes, 2);
	assert.equal(host.children[12].classList.contains('tm-hidden'), false);
});

test('new regex handles can hide case variants in the same batch after a successful save', () => {
	const { api, context, document } = loadUserscript();
	context.IntersectionObserver = undefined;
	context.performance = { now: () => 0 };
	const settings = new api.AppSettingsStorage();
	settings.setAutoAddRegexHandlesEnabled(true);
	const storage = new api.StorageV2(settings);
	storage.addRegex('^@promo');
	const originalSet = storage._setGM.bind(storage);
	let writes = 0;
	storage._setGM = (key: string, value: any) => {
		if (key === 'blocked_v3' && value.bridge.pending && ++writes === 1) return false;
		return originalSet(key, value);
	};
	const hider = new api.CommentHider(storage, new api.PairMetaStorage(settings), settings);
	const host = document.createElement('div');
	const firstAlias = createBlockedComment(document, '@PROMO').comment;
	const lastAlias = createBlockedComment(document, '@PROMO').comment;
	host.append(firstAlias, createBlockedComment(document, '@promo').comment, lastAlias);
	document.body.append(host);

	hider.doRefresh(host);
	assert.equal(firstAlias.classList.contains('tm-hidden'), false);
	assert.equal(lastAlias.classList.contains('tm-hidden'), false);
	hider.doRefresh(host);
	assert.equal(firstAlias.classList.contains('tm-hidden'), true);
	assert.equal(lastAlias.classList.contains('tm-hidden'), true);
	assert.equal(writes, 2);
});

test('keyword automation dislikes once and registers the matching handle', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	let hider: any = null;
	const matched: any[] = [];
	hider = new api.CommentHider(storage, pairStore, settings, (match: any) => {
		matched.push(match);
		storage.addHandle(match.handle);
		hider.rebuildLookup();
	});
	const { comment, dislike } = createBlockedComment(document, '@promo');
	const content = document.createElement('div');
	content.id = 'content-text';
	content.textContent = 'This is spam content';
	comment.appendChild(content);
	let clicks = 0;
	dislike.addEventListener('click', () => { clicks += 1; });
	settings.setKeywordAutomation({
		keywords: ['spam'],
		fields: { commentText: true, handle: false, pinned: false },
		actions: { dislike: true, blockHandle: true, createPair: false }
	});

	hider.applyHide(comment);
	hider.applyHide(comment);

	assert.equal(clicks, 1);
	assert.equal(matched.length, 1);
	assert.equal(matched[0].handle, '@promo');
	assert.equal(matched[0].field, 'commentText');
	assert.equal(storage.all().some((item: any) => item.type === 'handle' && item.value === '@promo'), true);
	assert.equal(comment.classList.contains('tm-hidden'), true);
});

test('keyword automation can match the pinned label without scanning comment text', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment, dislike } = createBlockedComment(document, '@alpha');
	const pinned = document.createElement('div');
	pinned.id = 'pinned-comment-badge';
	pinned.textContent = 'Pinned by channel owner';
	comment.appendChild(pinned);
	let clicks = 0;
	dislike.addEventListener('click', () => { clicks += 1; });
	settings.setKeywordAutomation({
		keywords: ['pinned'],
		fields: { commentText: false, handle: false, pinned: true },
		actions: { dislike: true, blockHandle: false, createPair: false }
	});

	hider.applyHide(comment);

	assert.equal(clicks, 1);
});

test('keyword automation master toggle prevents keyword actions', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const hider = new api.CommentHider(storage, pairStore, settings);
	const { comment, dislike } = createBlockedComment(document, '@alpha');
	const content = document.createElement('div');
	content.id = 'content-text';
	content.textContent = 'spam comment';
	comment.appendChild(content);
	let clicks = 0;
	dislike.addEventListener('click', () => { clicks += 1; });
	settings.setKeywordAutomation({
		keywords: ['spam'],
		fields: { commentText: true, handle: false, pinned: false },
		actions: { dislike: true, blockHandle: false, createPair: false }
	});
	settings.setKeywordAutomationEnabled(false);

	hider.applyHide(comment);

	assert.equal(clicks, 0);
});

test('reused comment nodes rerun keyword actions for a new comment identity', () => {
	const { api, document } = loadUserscript();
	const settings = new api.AppSettingsStorage();
	const storage = new api.StorageV2(settings);
	const pairStore = new api.PairMetaStorage(settings);
	const matches: string[] = [];
	const hider = new api.CommentHider(storage, pairStore, settings, (match: any) => matches.push(match.handle));
	const { comment, dislike } = createBlockedComment(document, '@first');
	const content = document.createElement('div');
	content.id = 'content-text';
	content.textContent = 'promo one';
	comment.appendChild(content);
	let clicks = 0;
	dislike.addEventListener('click', () => { clicks += 1; });
	settings.setKeywordAutomation({
		keywords: ['promo'],
		fields: { commentText: true, handle: false, pinned: false },
		actions: { dislike: true, blockHandle: true, createPair: false }
	});

	hider.applyHide(comment);
	comment.querySelector('#author-text > span').textContent = '@second';
	content.textContent = 'promo two';
	hider.applyHide(comment);

	assert.equal(clicks, 2);
	assert.equal(matches.join(','), '@first,@second');
});

test('keyword UCID-pair action adds the handle and queues pair creation once', async () => {
	const { api, document, context } = loadUserscript();
	context.addEventListener = () => {};
	const app = new api.App();
	app.apiConfig.setApiKey('test-key');
	app.settings.setKeywordAutomation({
		keywords: ['promo'],
		fields: { commentText: false, handle: true, pinned: false },
		actions: { dislike: false, blockHandle: false, createPair: true }
	});
	let pairCalls = 0;
	app.pairService.createPairsForHandles = async (handles: string[]) => {
		pairCalls += 1;
		assert.deepEqual(Array.from(handles), ['@promo']);
		return { created: 1, refreshed: 0, mismatches: 0, failed: 0, addedIds: 1, skipped: 0, items: [] };
	};
	const { comment } = createBlockedComment(document, '@promo');

	app.hider.applyHide(comment);
	app.hider.applyHide(comment);
	await Promise.resolve();

	assert.equal(app.storage.all().some((item: any) => item.type === 'handle' && item.value === '@promo'), true);
	assert.equal(pairCalls, 1);
});
