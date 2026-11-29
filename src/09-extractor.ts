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

		static getHandle(root: Element | null | undefined): string | null {
			if (!root) return null;
			const authors = Extractor._getAuthorElements(root);
			for (const author of authors) {
				const text = author.matches('#author-handle, #author-comment-badge') ? author.textContent : author.querySelector('span')?.textContent;
				const handle = sanitizeHandle(text);
				if (handle) return handle;
			}

			for (const author of authors) {
				const link = author.matches('a[href]') ? author : author.querySelector('a[href]');
				const match = /^(?:https:\/\/(?:www\.)?youtube\.com)?\/@([^/?#]+)/.exec(link?.getAttribute('href') || '');
				if (match) return sanitizeHandle('@' + decodeMaybe(match[1]));
			}
			return null;
		}

		static getHandleFromAuthorTarget(target: Element | null): string | null {
			const author = target?.closest?.(COMMENT_AUTHOR_SELECTOR);
			return Extractor.getHandle(Extractor.getCommentRoot(author));
		}

		static getChannelId(root: Element | null | undefined): string | null {
			if (!root) return null;
			const authors = Extractor._getAuthorElements(root);
			for (const author of authors) {
				const link = author.matches('a[href]') ? author : author.querySelector('a[href]');
				const match = /^(?:https:\/\/(?:www\.)?youtube\.com)?\/channel\/(UC[0-9A-Za-z_-]+)(?:[/?#]|$)/.exec(link?.getAttribute('href') || '');
				if (match && isChannelId(match[1])) return match[1];
			}
			const metadata = authors.flatMap(author => [author, ...Array.from(author.querySelectorAll('[data-channel-id], [channel-id]'))
				.filter(element => Extractor.getCommentRoot(element) === root)]);
			for (const attribute of ['data-channel-id', 'channel-id']) {
				for (const author of [root, ...metadata]) {
					const value = author.getAttribute(attribute);
					if (isChannelId(value)) return value;
				}
			}
			return null;
		}

		static getCommentRoot(node: any): Element | null {
			return node?.closest?.('ytd-comment-thread-renderer, ytd-comment-renderer, ytd-comment-view-model') || null;
		}
	}

