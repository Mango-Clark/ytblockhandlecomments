import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './helpers/load-userscript.ts';

function bindContextMenu() {
	const { api, document } = loadUserscript();
	api.App.prototype._bindGlobalEvents.call({
		hasHandleRule: () => false,
		addHandleRule: () => true,
		removeHandleRule: () => true
	});
	return { document };
}

function dispatchContextMenu(document: any, target: any) {
	const event = { type: 'contextmenu', target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
	document.dispatchEvent(event);
	return event.defaultPrevented;
}

test('comment author text and handle links are the only intercepted context menus', () => {
	const { document } = bindContextMenu();
	const comment = document.createElement('ytd-comment-renderer');
	const author = document.createElement('a');
	author.id = 'author-handle';
	author.setAttribute('href', '/@comment-author');
	author.textContent = '@comment-author';
	comment.appendChild(author);
	document.body.appendChild(comment);

	assert.equal(dispatchContextMenu(document, author), true);
});

test('the visible author badge supports right-click when the legacy author link is hidden', () => {
	const { document } = bindContextMenu();
	const comment = document.createElement('ytd-comment-view-model');
	const legacyAuthor = document.createElement('a');
	legacyAuthor.id = 'author-text';
	legacyAuthor.hidden = true;
	legacyAuthor.setAttribute('href', '/@old-author');
	const legacyText = document.createElement('span');
	legacyText.textContent = '@old-author';
	legacyAuthor.append(legacyText);
	const badge = document.createElement('span');
	badge.id = 'author-comment-badge';
	const text = document.createElement('span');
	text.textContent = '@comment-author';
	const accessibleCopy = document.createElement('span');
	accessibleCopy.textContent = ' @comment-author';
	badge.append(text, accessibleCopy);
	comment.append(legacyAuthor, badge);
	document.body.append(comment);

	assert.equal(dispatchContextMenu(document, text), true);
	assert.equal(document.querySelector('.tm-dialog b').textContent, '@comment-author');
});

test('non-author handle links keep the browser context menu', () => {
	const { document } = bindContextMenu();
	const channelLink = document.createElement('a');
	channelLink.setAttribute('href', '/@channel-page');
	channelLink.textContent = '@channel-page';
	document.body.appendChild(channelLink);

	const comment = document.createElement('ytd-comment-renderer');
	const bodyLink = document.createElement('a');
	bodyLink.setAttribute('href', '/@mentioned-channel');
	bodyLink.textContent = '@mentioned-channel';
	comment.appendChild(bodyLink);
	document.body.appendChild(comment);

	assert.equal(dispatchContextMenu(document, channelLink), false);
	assert.equal(dispatchContextMenu(document, bodyLink), false);
});
