import { isValidV2Snapshot } from './04a-storage-validation.ts';
import {
	COMMENT_SELECTOR,
	COMMENTS_HOST_SELECTOR,
	WATCH_ROOT_SELECTOR,
	findHandleItem,
	getItemKey,
	createLanguageSelect,
	getLang,
	getLanguagePreference,
	setLanguagePreference,
	sanitizeHandle,
	t,
	type BlockItem,
	type DialogRefreshContext,
	type PairRunStats,
	type PersistenceResult
} from './02-utils-i18n.ts';
import { AppSettingsStorage } from './03-app-settings-storage.ts';
import { StorageV2 } from './04-storage-v2.ts';
import { PairMetaStorage } from './05-pair-meta-storage.ts';
import { ApiConfigStorage } from './06-api-config-storage.ts';
import { PairService } from './07-pair-service.ts';
import { Dialog, Toast } from './08-toast-dialog.ts';
import { Extractor } from './09-extractor.ts';
import { CommentHider } from './10-comment-hider.ts';
import { MenuEnhancer } from './11-menu-enhancer.ts';
import { BlockListManager } from './12-block-list-manager.ts';
import { Logger } from './15-logger.ts';

	/* ----------------------------------------------------------
	 * 8. App Orchestrator (events, observers, cross-tab sync)
	 * ---------------------------------------------------------- */
	export class App {
		[key: string]: any;
		constructor() {
			this.settings = new AppSettingsStorage();
			this.logger = new Logger(this.settings);
			this.storage = new StorageV2(this.settings);
			this.pairStore = new PairMetaStorage(this.settings);
			this.apiConfig = new ApiConfigStorage();
			this.pairService = new PairService(this.storage, this.pairStore, this.apiConfig, this.settings, this.logger);
			this._keywordPairInFlight = new Set();
			this._keywordRefreshPending = false;
			this.hider = new CommentHider(this.storage, this.pairStore, this.settings, (match: any) => this._handleKeywordMatch(match));
			this.menu = new MenuEnhancer(this);
			this.manager = new BlockListManager(this);
			this._menuCommandIds = [];
			this._lastPairRunResult = null;
			this._commentsHost = null;
			this._commentObserver = null;
			this._commentMutationFrame = null;
			this._pendingMutationRoots = new Set();
			this._pendingRemovedRoots = new Set();
			this._hostObserver = null;
			this._hostObserverRoot = null;
			this._pageSyncPending = false;
			this._pageKey = null;
			this._hostLookupAttempts = 0;
			this._pairBanner = null;
			this._bindGlobalEvents();
			this._bindNavigationEvents();
			this._syncAcrossTabs();
			this._registerMenu();
			this._schedulePageSync();
			if (this.storage.getReadStatus().invalid.length) Toast.show(t('storageDataInvalid'), 10000);
			else if ([this.settings, this.logger, this.storage, this.pairStore, this.apiConfig].some((store: any) => !store.getReadStatus?.().ok)) Toast.show(t('storageReadFailed'), 6000);
			if ([this.settings, this.pairStore].some(store => store.getLastSaveError())) Toast.show(t('storageSaveFailed'), 6000);
			this.logger.info('Application started');
		}

		findHandleRule(handle: any) {
			return findHandleItem(this.storage.all(), handle, this.settings.isHandleCaseSensitive());
		}

		hasHandleRule(handle: any) {
			return !!this.findHandleRule(handle);
		}

		addHandleRule(handle: any) {
			const ok = this.storage.addHandle(handle);
			if (ok) {
				this.refreshAfterStorageChange();
				this._resolveAddedHandle(handle);
			}
			return ok;
		}

		_resolveAddedHandle(handle: any) {
			if (this.settings.isLowPerformanceMode?.()) return;
			const normalized = sanitizeHandle(handle);
			if (!normalized || !this.settings.isPairOnBlockEnabled() || this.pairStore.getPair(normalized)) return;
			const key = this.settings.isHandleCaseSensitive() ? normalized : normalized.toLocaleLowerCase();
			if (this._keywordPairInFlight.has(key)) return;
			this._keywordPairInFlight.add(key);
			void this.pairService.createPairsForHandles([normalized], { automatic: true, stage: 'onBlock' })
				.then((stats: PairRunStats) => { this._lastPairRunResult = stats; })
				.catch(() => { })
				.finally(() => {
					this._keywordPairInFlight.delete(key);
					this._scheduleKeywordRefresh();
				});
		}

		removeHandleRule(handle: any) {
			const item = this.findHandleRule(handle);
			if (!item) return false;
			return this.removeEntry(item);
		}

		removeEntry(item: BlockItem) {
			return this.removeEntries([item]);
		}

		removeEntries(items: BlockItem[]) {
			const removeKeys = new Set((items || []).map(getItemKey).filter(Boolean));
			const currentItems: BlockItem[] = this.storage.all();
			const selectedItems = currentItems.filter(item => removeKeys.has(getItemKey(item)));
			if (!selectedItems.length) return false;
			const handles = selectedItems.filter(item => item.type === 'handle').map(item => item.value);
			const artifactIds = this.pairService.collectHandleArtifactIds(handles);
			const previousRules = handles.length ? this.storage.allStoredRules() : [];
			const nextItems = currentItems.filter(item => !removeKeys.has(getItemKey(item)) && (item.type !== 'id' || !artifactIds.has(item.value)));
			if (!this.storage.setAllResult(nextItems).ok) return false;
			const saved = !handles.length || this._finishPairDeletion(previousRules, () => this.pairStore.removePairs(handles));
			this.refreshAfterStorageChange();
			return saved;
		}

		clearAllEntries() {
			const previousRules = this.storage.allStoredRules();
			if (!this.storage.setAllResult([]).ok) return false;
			const saved = this._finishPairDeletion(previousRules, () => this.pairStore.clearPairs());
			this.refreshAfterStorageChange();
			return saved;
		}

		_finishPairDeletion(previousRules: BlockItem[], deletePairs: () => PersistenceResult<unknown>) {
			const changes = this.storage.captureRuleChanges(previousRules);
			if (deletePairs().ok) return true;
			if (changes.entries.size) {
				const rollback = this.storage.restoreTouchedItems(previousRules, changes);
				if (!rollback.ok) this.logger.warn('Block list rollback failed', { error: String(rollback.error) });
			}
			return false;
		}

		refreshAfterStorageChange(reason: 'all' | 'storage' = 'storage') {
			this.hider.rebuildLookup();
			const mode = this._getPageMode();
			const host = this._commentsHost?.isConnected ? this._commentsHost : this._findCommentsHost(mode);
			this.hider.refreshScheduled(host || undefined);
			this._syncPairBanner();
			Dialog.refreshAll(reason);
		}

		refreshUiOnly() {
			Dialog.refreshAll();
		}

		refreshLanguageUi() {
			this._registerMenu();
			this._syncPairBanner();
			for (const placeholder of document.querySelectorAll<HTMLElement>('.tm-block-placeholder')) {
				placeholder.textContent = t(placeholder.tagName.toLowerCase() === 'button' ? 'blockedCommentReveal' : 'blockedCommentPlaceholder');
				placeholder.lang = getLang();
			}
			for (const item of document.querySelectorAll<HTMLElement>('.tm-hide-channel')) {
				const label = item.querySelector('.tm-menu-script-label');
				if (label) label.textContent = t(item.getAttribute('data-tm-state') === 'blocked' ? 'menuUnhide' : 'menuHide');
				item.lang = getLang();
			}
			Dialog.refreshAll();
		}

		getLastPairRunResult() {
			return this._lastPairRunResult;
		}

		showPairResultDialog(stats: PairRunStats) {
			this.manager._showPairResultDialog(stats);
		}

		async testApiKey() {
			const keyRevision = this.apiConfig.getKeyRevision();
			const result = await this.pairService.testApiKey();
			const persistence = this.apiConfig.setLastTestResult(result, keyRevision);
			if (!persistence.ok) return { ok: false, result, error: persistence.error };
			this.refreshUiOnly();
			if (persistence.discarded) return { ok: true, discarded: true };
			this.logger[result.ok ? 'info' : 'warn']('API key test completed', { category: result.category, ok: result.ok });
			return { ok: true, result };
		}

		runPairUpdate(mode = 'update', handles: string[] | null = null) {
			if (this._pairRunPromise) {
				this.logger?.debug?.('Pair operation joined existing run', { mode });
				return this._pairRunPromise;
			}
			const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
			this._pairRunController = controller;
			const run = async () => {
				this.logger?.info?.('Pair operation started', { mode, selection: handles ? 'selected' : 'all', selectedCount: handles?.length || 0 });
				try {
					const stats = mode === 'create'
						? (handles ? await this.pairService.createPairsForHandles(handles, { signal: controller?.signal || null }) : await this.pairService.createMissingPairs({ signal: controller?.signal || null }))
						: (handles ? await this.pairService.updatePairsForHandles(handles, { signal: controller?.signal || null }) : await this.pairService.updatePairs({ includeMissing: true, signal: controller?.signal || null }));
					this._lastPairRunResult = stats;
					this.refreshAfterStorageChange();
					this.logger[stats.failed ? 'warn' : 'info']('Pair operation completed', {
						mode,
						created: stats.created,
						refreshed: stats.refreshed,
						failed: stats.failed,
						skipped: stats.skipped,
						persistenceFailures: stats.persistenceFailures || 0
					});
					return stats;
				} catch (error) {
					const code = (error as any)?.code;
					this.logger?.warn?.('Pair operation failed', { mode, reason: code === 'timeout' || code === 'cancelled' ? code : 'operation-error' });
					throw error;
				}
			};
			this._pairRunPromise = run().finally(() => {
				this._pairRunPromise = null;
				this._pairRunController = null;
			});
			return this._pairRunPromise;
		}

		cancelPairUpdate() {
			if (this._pairRunController) this.logger?.debug?.('Pair operation cancellation requested');
			this._pairRunController?.abort();
		}

		_scheduleKeywordRefresh() {
			if (this._keywordRefreshPending) return;
			this._keywordRefreshPending = true;
			requestAnimationFrame(() => {
				this._keywordRefreshPending = false;
				this.refreshAfterStorageChange();
			});
		}

		_handleKeywordMatch(match: any) {
			const handle = sanitizeHandle(match?.handle);
			const actions = match?.actions || {};
			if (!handle || (!actions.blockHandle && !actions.createPair)) return;
			const added = this.storage.addHandle(handle);
			if (added) {
				this.logger.info('Keyword action added a block rule', { handle, createPair: !!actions.createPair });
				this.hider.rebuildLookup();
				this._scheduleKeywordRefresh();
				if (!actions.createPair) this._resolveAddedHandle(handle);
			}
			if (this.settings.isLowPerformanceMode?.() || !actions.createPair || this.pairStore.getPair(handle)) return;
			const key = this.settings.isHandleCaseSensitive() ? handle : handle.toLocaleLowerCase();
			if (this._keywordPairInFlight.has(key)) return;
			this._keywordPairInFlight.add(key);
			void this.pairService.createPairsForHandles([handle], { automatic: true })
				.then((stats: PairRunStats) => { this._lastPairRunResult = stats; })
				.catch(() => { })
				.finally(() => {
					this._keywordPairInFlight.delete(key);
					this._scheduleKeywordRefresh();
				});
		}

		_bindGlobalEvents() {
			document.addEventListener('contextmenu', (ev) => {
				const handle = Extractor.getHandleFromAuthorTarget(ev.target as Element | null);
				if (!handle) return;
				const isBlocked = this.hasHandleRule(handle);

				ev.preventDefault();
				Dialog.show({
					title: isBlocked ? t('unblock') : t('block'),
					body: (() => {
						const d = document.createElement('div');
						const p = document.createElement('p');
						p.textContent = isBlocked ? t('confirmUnblock') : t('confirmBlock');
						const b = document.createElement('b'); b.textContent = handle;
						d.append(p, b);
						return d;
					})(),
					buttons: [{ label: t('close'), value: false }, { label: isBlocked ? t('unblock') : t('block'), value: true, primary: true }],
					onRefresh: (ctx: DialogRefreshContext) => {
						ctx.setTitle(isBlocked ? t('unblock') : t('block'));
						const paragraph = ctx.content.querySelector('p');
						if (paragraph) paragraph.textContent = isBlocked ? t('confirmUnblock') : t('confirmBlock');
						ctx.buttons[0].textContent = t('close');
						ctx.buttons[1].textContent = isBlocked ? t('unblock') : t('block');
					}
				}).then(ok => {
					if (!ok) return;
					if (isBlocked) {
						Toast.show(this.removeHandleRule(handle) ? t('removed', handle) : t('storageSaveFailed'));
					}
					else {
						Toast.show(this.addHandleRule(handle) ? t('added', handle) : t('storageSaveFailed'));
					}
				});
			}, { capture: true });
		}

		_bindNavigationEvents() {
			const onNavigate = () => this._schedulePageSync();
			window.addEventListener('yt-navigate-finish', onNavigate, true);
			window.addEventListener('popstate', onNavigate, true);
			document.addEventListener('yt-page-data-updated', onNavigate, true);
			this._patchHistoryNavigation(onNavigate);
			document.addEventListener('visibilitychange', () => {
				if (!document.hidden) this._schedulePageSync();
			});
		}

		_patchHistoryNavigation(onNavigate: () => void) {
			const history = window.history as any;
			if (!history || history.__ytBlockNavigationPatched) return;
			for (const method of ['pushState', 'replaceState']) {
				const original = history[method];
				if (typeof original !== 'function') continue;
				history[method] = (...args: any[]) => {
					const result = original.apply(history, args);
					onNavigate();
					return result;
				};
			}
			history.__ytBlockNavigationPatched = true;
		}

		_schedulePageSync() {
			if (this._pageSyncPending) return;
			this._pageSyncPending = true;
			requestAnimationFrame(() => {
				this._pageSyncPending = false;
				this._syncPageState();
			});
		}

		_getPageMode() {
			const path = location.pathname || '';
			if (path === '/watch') return 'watch';
			if (/^\/shorts\/[^/]+/.test(path)) return 'shorts';
			return 'unsupported';
		}

		_getPageKey(mode: string) {
			if (mode === 'watch') {
				const videoId = new URLSearchParams(location.search || '').get('v') || '';
				return `watch:${videoId}`;
			}
			if (mode === 'shorts') {
				const match = /^\/shorts\/([^/?#]+)/.exec(location.pathname || '');
				return `shorts:${match?.[1] || ''}`;
			}
			return `unsupported:${location.pathname || ''}`;
		}

		_getPageRoot(mode: string): Element | null {
			if (mode === 'watch') return document.querySelector(WATCH_ROOT_SELECTOR);
			if (mode === 'shorts') return this._getShortsActiveScope();
			return null;
		}

		_getShortsActiveScope(): Element | null {
			const activeRenderer = document.querySelector(
				'ytd-reel-video-renderer[is-active], ytd-reel-video-renderer[aria-hidden="false"]'
			);
			if (activeRenderer) return activeRenderer;
			return Array.from(document.querySelectorAll(
				'ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]'
			)).find(panel => !!panel.querySelector(COMMENT_SELECTOR)) || null;
		}

		_findCommentsHost(mode: string): Element | null {
			if (mode === 'watch') return document.querySelector(COMMENTS_HOST_SELECTOR);
			if (mode === 'shorts') return this._findShortsCommentsHost();
			return null;
		}

		_recordDiagnostic(reason: string, mode = this._getPageMode()) {
			const metrics = this.hider?._metrics;
			if (!metrics) return;
			metrics.diagnosticCounts ||= {};
			metrics.diagnosticCounts[reason] = (metrics.diagnosticCounts[reason] || 0) + 1;
			metrics.lastDiagnostic = `${mode}:${reason}`;
			this.logger?.debug?.('Selector diagnostic', { mode, reason });
		}

		_getAncestorChain(node: Element | null | undefined): Element[] {
			const chain: Element[] = [];
			let current = node;
			while (current?.nodeType === 1) {
				chain.push(current);
				current = current.parentElement;
			}
			return chain;
		}

		_findLowestSharedAncestor(nodes: Element[]) {
			const items = (nodes || []).filter(node => node?.nodeType === 1);
			if (!items.length) return null;
			const firstChain = this._getAncestorChain(items[0]);
			for (const candidate of firstChain) {
				if (items.every(node => candidate === node || candidate.contains?.(node))) return candidate;
			}
			return null;
		}

		_isBroadCommentsHost(node: Element | null | undefined) {
			if (!node || node.nodeType !== 1) return true;
			const tag = (node.tagName || '').toLowerCase();
			return node === document.body || node === document.documentElement || tag === 'ytd-app';
		}

		_refineSharedCommentsHost(ancestor: Element | null, commentRoots: Element[]) {
			let current = ancestor;
			const roots = (commentRoots || []).filter(node => node?.nodeType === 1);
			if (!current || !roots.length) return null;
			while (current && this._isBroadCommentsHost(current)) {
				const nextCandidates = new Set();
				for (const root of roots) {
					let cursor = root;
					while (cursor?.parentElement && cursor.parentElement !== current) {
						cursor = cursor.parentElement;
					}
					if (!cursor || cursor.parentElement !== current) return null;
					nextCandidates.add(cursor);
					if (nextCandidates.size > 1) return null;
				}
				current = (nextCandidates.values().next().value as Element | undefined) || null;
			}
			return current && !this._isBroadCommentsHost(current) ? current : null;
		}

		_findShortsCommentContainer(root: Element | null) {
			let current = root?.parentElement || null;
			while (current?.matches?.(COMMENT_SELECTOR)) current = current.parentElement;
			return current && !this._isBroadCommentsHost(current) ? current : null;
		}

		_findShortsCommentsHost() {
			const scope = this._getShortsActiveScope();
			if (!scope) return null;
			const commentNodes = Array.from(scope.querySelectorAll(COMMENT_SELECTOR))
				.filter(node => node?.isConnected);
			if (!commentNodes.length) return null;
			const commentRoots = commentNodes
				.map(node => Extractor.getCommentRoot(node) || node)
				.filter(node => node?.nodeType === 1);
			if (!commentRoots.length) return null;
			const containers = commentRoots.map(root => this._findShortsCommentContainer(root));
			if (containers.some(container => !container)) return null;
			if (containers.length === 1) return containers[0];
			const sharedAncestor = this._findLowestSharedAncestor(containers as Element[]);
			if (!sharedAncestor) return null;
			return this._refineSharedCommentsHost(sharedAncestor, commentRoots);
		}

		_disconnectHostObserver() {
			if (!this._hostObserver) return;
			this._hostObserver.disconnect();
			this._hostObserver = null;
		}

		_disconnectCommentObserver() {
			if (this._commentMutationFrame !== null) cancelAnimationFrame(this._commentMutationFrame);
			this._commentMutationFrame = null;
			this._pendingMutationRoots?.clear?.();
			this._pendingRemovedRoots?.clear?.();
			if (this._commentObserver) this._commentObserver.disconnect();
			this._commentObserver = null;
			this._commentsHost = null;
			this.hider.resetObservation();
		}

		_watchForCommentsHost(mode: string, root: Element | null) {
			if (mode === 'unsupported') return;
			if (this._hostObserverRoot !== root) {
				this._disconnectHostObserver();
				this._hostObserverRoot = root;
				this._hostLookupAttempts = 0;
			}
			if (this._hostObserver || this._hostLookupAttempts > 20) return;
			if (!root) { this._recordDiagnostic('page-root-missing', mode); return; }
			let hostLookupPending = false;
			let observer: MutationObserver | null = null;
			observer = new MutationObserver(() => {
				if (hostLookupPending) return;
				hostLookupPending = true;
				requestAnimationFrame(() => {
					hostLookupPending = false;
					if (this._hostObserver !== observer) return;
					if (++this._hostLookupAttempts > 20) {
						this._recordDiagnostic('comments-host-timeout', mode);
						this._disconnectHostObserver();
						return;
					}
					const currentMode = this._getPageMode();
					if (currentMode !== mode) {
						this._disconnectHostObserver();
						return;
					}
					const host = this._findCommentsHost(currentMode);
					if (host) this._attachCommentsHost(host);
				});
			});
			this._hostObserver = observer;
			observer.observe(root, { childList: true, subtree: true });
		}

		_collectRefreshRoots(node: any, roots: Set<Element>) {
			if (node?.nodeType !== 1) return;
			if (node.matches?.(COMMENT_SELECTOR)) roots.add(node);
			const currentRoot = Extractor.getCommentRoot(node);
			if (currentRoot) roots.add(currentRoot);
			node.querySelectorAll?.(COMMENT_SELECTOR).forEach((commentNode: Element) => roots.add(commentNode));
		}

		_collectMutationTargetRoot(target: any, roots: Set<Element>) {
			const element = target?.nodeType === 1 ? target : target?.parentElement || target?.parentNode;
			const root = Extractor.getCommentRoot(element);
			if (root) roots.add(root);
		}

		_handleCommentMutations(muts: MutationRecord[]) {
			this._pendingMutationRoots ||= new Set();
			this._pendingRemovedRoots ||= new Set();
			for (const m of muts) {
				if (m.addedNodes?.length) {
					const targetRoot = Extractor.getCommentRoot(m.target);
					if (targetRoot) this._pendingMutationRoots.add(targetRoot);
					for (const node of m.addedNodes) this._collectRefreshRoots(node, this._pendingMutationRoots);
				}
				if (m.type === 'attributes' || m.type === 'characterData') {
					this._collectMutationTargetRoot(m.target, this._pendingMutationRoots);
				}
				for (const node of m.removedNodes || []) this._collectRefreshRoots(node, this._pendingRemovedRoots);
			}
			if (this._commentMutationFrame != null) return;
			const observer = this._commentObserver;
			this._commentMutationFrame = -1;
			const frame = requestAnimationFrame(() => {
				this._commentMutationFrame = null;
				const roots = this._pendingMutationRoots;
				const removedRoots = this._pendingRemovedRoots;
				this._pendingMutationRoots = new Set();
				this._pendingRemovedRoots = new Set();
				if (observer !== this._commentObserver) return;
				this.hider.unobserveNodes(removedRoots);
				if (!roots.size) return;
				this.hider.noteMutationBatch();
				this.hider.refreshNodes(roots, { invalidate: true });
			});
			if (this._commentMutationFrame === -1) this._commentMutationFrame = frame;
		}

		_attachCommentsHost(host: Element | null) {
			this._disconnectHostObserver();
			if (!host) return;
			this._hostObserverRoot = null;
			if (this._commentsHost !== host || !this._commentObserver) {
				this._disconnectCommentObserver();
				this._commentsHost = host;
				this.logger?.debug?.('Comment observer attached', { mode: this._getPageMode() });
				this._commentObserver = new MutationObserver(muts => this._handleCommentMutations(muts));
				this._commentObserver.observe(host, {
					childList: true,
					subtree: true,
					attributes: true,
					attributeFilter: ['href', 'data-channel-id', 'channel-id'],
					characterData: true
				});
			}
			this.hider.refreshScheduled(host);
		}

		_syncPageState() {
			const mode = this._getPageMode();
			const pageKey = this._getPageKey(mode);
			if (this._pageKey !== pageKey) {
				this._pageKey = pageKey;
				this._hostObserverRoot = null;
				this._hostLookupAttempts = 0;
				if (mode !== 'unsupported') {
					this._disconnectHostObserver();
					this._disconnectCommentObserver();
				}
				this.hider.resetTransientState();
			}
			if (mode === 'unsupported') {
				this._recordDiagnostic('unsupported-page', mode);
				this._disconnectHostObserver();
				this._disconnectCommentObserver();
				this._syncPairBanner();
				return;
			}
			const host = this._findCommentsHost(mode);
			if (host) this._attachCommentsHost(host);
			else {
				this._recordDiagnostic('comments-host-missing', mode);
				this._disconnectCommentObserver();
				this._watchForCommentsHost(mode, this._getPageRoot(mode));
			}
			this._syncPairBanner();
		}

		_syncAcrossTabs() {
			if (typeof GM_addValueChangeListener === 'function') {
				GM_addValueChangeListener('blocked_v2', (_k, _old, val, remote) => {
					if (!remote) return;
					if (!isValidV2Snapshot(val)) {
						const refreshed = this.storage.refreshFromStorage?.();
						if (this.storage.getReadStatus?.().ok === false) Toast.show(t(this.storage.getReadStatus().invalid.length ? 'storageDataInvalid' : 'storageReadFailed'));
						else if (!refreshed && this.storage.getLastSaveError?.()) Toast.show(t('storageSaveFailed'));
						else if (refreshed) this.refreshAfterStorageChange();
						return;
					}
					if (val && val.version === 2 && Array.isArray(val.items)) {
						if (this.storage.mergeRemote(val) === false) {
							if (this.storage.getReadStatus?.().ok === false) Toast.show(t(this.storage.getReadStatus().invalid.length ? 'storageDataInvalid' : 'storageReadFailed'));
							else if (this.storage.getLastSaveError?.()) Toast.show(t('storageSaveFailed'));
							return;
						}
						this.refreshAfterStorageChange();
						Toast.show(t('syncToast'));
					}
				});
				GM_addValueChangeListener('pair_meta_v1', (_k, _old, val, remote) => {
					if (!remote) return;
					if (!val || (val.version != null && ![1, 2].includes(val.version)) || !Array.isArray(val.pairs)) return;
					const changed = this.pairStore.mergeRemote
						? this.pairStore.mergeRemote(val)
						: (this.pairStore.setAllLocal(val), true);
					if (!changed) return;
					this.refreshAfterStorageChange();
					Toast.show(t('pairSyncToast'));
				});
				GM_addValueChangeListener('youtube_data_api_v3_config', (_k, _old, val, remote) => {
					if (!remote) return;
					const apiReadStatus = this.apiConfig.getReadStatus?.();
					if (apiReadStatus && !apiReadStatus.ok) return;
					this.apiConfig.setAllLocal(val);
					this.refreshUiOnly();
				});
				GM_addValueChangeListener('app_settings_v1', (_k, _old, val, remote) => {
					if (!remote) return;
					const settingsReadStatus = this.settings.getReadStatus?.();
					if (settingsReadStatus && !settingsReadStatus.ok) return;
					let latest;
					try { latest = GM_getValue('app_settings_v1', val); } catch { return; }
					this.settings.setAllLocal(latest);
					this.refreshAfterStorageChange('all');
				});
				GM_addValueChangeListener('lang', (_k, _old, _val, remote) => {
					if (!remote) return;
					this.refreshLanguageUi();
				});
			}
		}

		_syncPairBanner() {
			if (this._getPageMode() !== 'watch') {
				this._pairBanner?.remove();
				this._pairBanner = null;
				return;
			}
			const summary = this.pairService.getSummary();
			if (!this.pairService.shouldNotify(summary)) {
				this._pairBanner?.remove();
				this._pairBanner = null;
				return;
			}
			if (!this._pairBanner) {
				const banner = document.createElement('div');
				banner.className = 'tm-banner';
				const title = document.createElement('strong');
				const body = document.createElement('p');
				const actions = document.createElement('div');
				actions.className = 'actions';
				const updateBtn = Object.assign(document.createElement('button'), {
					className: 'primary'
				});
				updateBtn.dataset.role = 'update';
				const laterBtn = Object.assign(document.createElement('button'), {
					className: 'secondary'
				});
				laterBtn.dataset.role = 'later';
				updateBtn.addEventListener('click', async () => {
					updateBtn.disabled = true;
					laterBtn.disabled = true;
					updateBtn.textContent = t('pairWorking');
					try {
						const stats = await this.runPairUpdate('update');
						Toast.show(t('pairResult', stats), 3200);
						this.showPairResultDialog(stats);
					} catch (error) {
						Toast.show(t('operationFailed', error instanceof Error ? error.message : String(error)), 3200);
					} finally {
						updateBtn.disabled = false;
						laterBtn.disabled = false;
						updateBtn.textContent = t('pairUpdate');
						this._syncPairBanner();
					}
				});
				laterBtn.addEventListener('click', () => {
					this.pairService.dismissNotification();
					this._syncPairBanner();
				});
				actions.append(updateBtn, laterBtn);
				banner.append(title, body, actions);
				document.body.appendChild(banner);
				this._pairBanner = banner;
			}
			this._pairBanner.querySelector('strong').textContent = t('pairBannerTitle');
			this._pairBanner.lang = getLang();
			this._pairBanner.querySelector('p').textContent = t('pairBannerBody', summary.stale, summary.mismatch);
			this._pairBanner.querySelector('[data-role="update"]').textContent = t('updateNow');
			this._pairBanner.querySelector('[data-role="later"]').textContent = t('later');
		}

		_registerMenu() {
			try {
				if (typeof GM_unregisterMenuCommand === 'function') {
					for (const id of this._menuCommandIds.splice(0)) {
						try { GM_unregisterMenuCommand(id); } catch { }
					}
				}
				const manageId = GM_registerMenuCommand(t('menuManage') || 'Manage', () => this.manager.openList());
				const settingsId = GM_registerMenuCommand(t('menuSettings') || 'Settings', () => this.manager.openSettings());
				const clearId = GM_registerMenuCommand(t('menuClear') || 'Clear', () => {
					Dialog.show({
						title: t('clear') || 'Reset',
						body: (() => { const p = document.createElement('p'); p.textContent = t('confirmClear') || 'Reset all blocked entries?'; return p; })(),
						buttons: [{ label: t('close') || 'Close', value: false }, { label: t('clear') || 'Reset', value: true, primary: true }],
						onRefresh: (ctx: DialogRefreshContext) => {
							ctx.setTitle(t('clear') || 'Reset');
							if (ctx.content.firstChild) ctx.content.firstChild.textContent = t('confirmClear') || 'Reset all blocked entries?';
							ctx.buttons[0].textContent = t('close') || 'Close';
							ctx.buttons[1].textContent = t('clear') || 'Reset';
						}
				}).then(ok => {
					if (!ok) return;
					Toast.show(this.clearAllEntries() ? (t('clear') || 'Reset') : t('storageSaveFailed'));
				});
				});
				const langId = GM_registerMenuCommand('🌐 ' + t('languageLabel'), () => {
					const label = document.createElement('label');
					label.className = 'tm-language-picker';
					const text = document.createElement('span');
					const select = createLanguageSelect();
					label.append(text, select);
					select.addEventListener('change', () => {
						if (!setLanguagePreference(select.value)) {
							select.value = getLanguagePreference();
							Toast.show(t('storageSaveFailed'));
							return;
						}
						this.refreshLanguageUi();
						Toast.show(t('languageChanged'));
					});
					Dialog.show({ title: t('languageLabel'), body: label,
						buttons: [{ label: t('close'), value: false, primary: true }],
						onRefresh: ctx => {
							ctx.setTitle(t('languageLabel'));
							text.textContent = t('languageLabel');
							select.options[0].textContent = t('languageAutomatic');
							select.value = getLanguagePreference();
							ctx.buttons[0].textContent = t('close');
						}
					});
				});
				this._menuCommandIds = [manageId, settingsId, clearId, langId].filter(Boolean);
			} catch { /* Tampermonkey menu may be unavailable in some envs */ }
		}
	}

