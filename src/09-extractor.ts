import {
	decodeMaybe,
	isChannelId,
	sanitizeHandle
} from './02-utils-i18n.ts';

const COMMENT_AUTHOR_SELECTOR = '#author-text, #author-handle, #author-comment-badge';

	/* ----------------------------------------------------------
	 * 8. Handle extractor (robust to DOM changes)
	 * ---------------------------------------------------------- */
	export class Extractor {
		[key: string]: any;
		static _getAuthorElements(root: Element): Element[] {
			return Array.from(root.querySelectorAll(COMMENT_AUTHOR_SELECTOR + ', #author-thumbnail'))
				.filter(author => Extractor.getCommentRoot(author) === root);
		}

		static _getAuthorTextHandle(author: Element): string | null {
			if (author.matches('#author-comment-badge')) {
				return sanitizeHandle(author.textContent?.trim().split(/\s+/, 1)[0]);
			}
			const text = author.matches('#author-handle') ? author.textContent : author.querySelector('span')?.textContent;
			return sanitizeHandle(text);
		}

		static _getAuthorLinkHandle(author: Element): string | null {
			const link = author.matches('a[href]') ? author : author.querySelector('a[href]');
			const match = /^(?:https:\/\/(?:www\.)?youtube\.com)?\/@([^/?#]+)/.exec(link?.getAttribute('href') || '');
			return match ? sanitizeHandle('@' + decodeMaybe(match[1])) : null;
		}

		static _getVisibleBadge(authors: Element[]): Element | undefined {
			return authors.find(author => author.matches('#author-comment-badge') && author.getAttribute('hidden') === null);
		}

		static getHandle(root: Element | null | undefined): string | null {
			if (!root) return null;
			const authors = Extractor._getAuthorElements(root);
			const badge = Extractor._getVisibleBadge(authors);
			const displayedHandle = badge && Extractor._getAuthorTextHandle(badge);
			if (displayedHandle) return displayedHandle;

			for (const author of authors) {
				const handle = Extractor._getAuthorTextHandle(author);
				if (handle) return handle;
			}

			for (const author of authors) {
				const handle = Extractor._getAuthorLinkHandle(author);
				if (handle) return handle;
			}
			return null;
		}

		static getHandleFromAuthorTarget(target: Element | null): string | null {
			const author = target?.closest?.(COMMENT_AUTHOR_SELECTOR);
			const comment = Extractor.getCommentRoot(author);
			if (!author || !comment) return null;
			return Extractor._getAuthorTextHandle(author) || Extractor._getAuthorLinkHandle(author) || Extractor.getHandle(comment);
		}

		static _getAuthorChannelId(author: Element): string | null {
			const link = author.matches('a[href]') ? author : author.querySelector('a[href]');
			const match = /^(?:https:\/\/(?:www\.)?youtube\.com)?\/channel\/(UC[0-9A-Za-z_-]+)(?:[/?#]|$)/.exec(link?.getAttribute('href') || '');
			return match && isChannelId(match[1]) ? match[1] : null;
		}

		static _getChannelIdAttributes(root: Element, authors: Element[], includeRoot: boolean): string | null {
			const metadata = authors.flatMap(author => [author, ...Array.from(author.querySelectorAll('[data-channel-id], [channel-id]'))
				.filter(element => Extractor.getCommentRoot(element) === root)]);
			if (includeRoot) metadata.unshift(root);
			for (const attribute of ['data-channel-id', 'channel-id']) {
				for (const author of metadata) {
					const value = author.getAttribute(attribute);
					if (isChannelId(value)) return value;
				}
			}
			return null;
		}

		static getChannelId(root: Element | null | undefined): string | null {
			if (!root) return null;
			let authors = Extractor._getAuthorElements(root);
			const badge = Extractor._getVisibleBadge(authors);
			let includeRoot = true;
			if (badge) {
				const badgeChannel = Extractor._getAuthorChannelId(badge) || Extractor._getChannelIdAttributes(root, [badge], false);
				if (badgeChannel) return badgeChannel;
				const visibleHandle = Extractor._getAuthorTextHandle(badge)?.toLowerCase();
				if (visibleHandle) {
					const authorHandles = authors.map(author => ({
						author,
						handle: (Extractor._getAuthorTextHandle(author) || Extractor._getAuthorLinkHandle(author))?.toLowerCase()
					}));
					if (authorHandles.some(({ handle }) => handle && handle !== visibleHandle)) {
						authors = authorHandles.filter(({ handle }) => handle === visibleHandle).map(({ author }) => author);
						includeRoot = false;
					}
				}
			}
			for (const author of authors) {
				const id = Extractor._getAuthorChannelId(author);
				if (id) return id;
			}
			return Extractor._getChannelIdAttributes(root, authors, includeRoot);
		}

		static getCommentRoot(node: any): Element | null {
			return node?.closest?.('ytd-comment-thread-renderer, ytd-comment-renderer, ytd-comment-view-model') || null;
		}
	}

