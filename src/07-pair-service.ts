import {
	PAIR_NOTICE_COOLDOWN_MS,
	formatApiTestResult,
	getHandleCompareKey,
	getLang,
	isChannelId,
	sanitizeHandle,
	t,
	type ApiConfigLike,
	type ApiTestCategory,
	type ApiTestResult,
	type BlockItem,
	type PairRecord,
	type PairLookupStage,
	type PairLookupMethod,
	type PairRunItem,
	type PairRunStats,
	type PairStoreLike,
	type SettingsLike,
	type StorageLike
} from './02-utils-i18n.ts';
import type { StorageV2 } from './04-storage-v2.ts';

const PAIR_LOOKUP_CONCURRENCY = 8;
const PAIR_LOOKUP_CACHE_LIMIT = 256;
const PAIR_LOOKUP_TIMEOUT_MS = 15000;
type PairLogTrace = { run: number; item: number; total: number };
type PairJob = { handle: string; rule: string; revision: NonNullable<ReturnType<StorageV2['getHandleRuleRevision']>> };
type PendingRefresh = { job: PairJob; next: PairRecord; pairRevision: string; cacheKey: string; trace: PairLogTrace; startedAt: number };
const logFailureReason = (error: unknown) => {
	const code = (error as { code?: unknown })?.code;
	return code === 'timeout' || code === 'cancelled' ? code : 'network-or-response';
};

function classifyApiFailure(status: number, reason: unknown): ApiTestCategory {
	if (typeof reason === 'string' && (reason.includes('quota') || reason.includes('dailyLimit'))) return 'quota';
	if (status === 400) return 'invalid';
	if (status === 403) return 'forbidden';
	return 'unknown';
}

	/* ----------------------------------------------------------
	 * 6. Pair resolution and policy
	 * ---------------------------------------------------------- */
	export class PairService {
		[key: string]: any;
		constructor(storage: StorageLike, pairStore: PairStoreLike, apiConfig: ApiConfigLike, settings: SettingsLike, logger: any = null) {
			this.storage = storage;
			this.pairStore = pairStore;
			this.storage.attachPairStore?.(pairStore);
			this.apiConfig = apiConfig;
			this.settings = settings;
			this.logger = logger;
			this._busy = false;
			this._idlePromise = null;
			this._lookupCache = new Map();
			this._activeLookups = 0;
			this._lookupWaiters = [];
			this._lookupTimeoutMs = PAIR_LOOKUP_TIMEOUT_MS;
			this._runSequence = 0;
			this._requestSequence = 0;
		}
		getBlockedHandles() {
			return this.storage.all().filter((item: BlockItem) => item.type === 'handle').map((item: BlockItem) => item.value);
		}
		getBlockedIdSet(items: BlockItem[] = this.storage.all()): Set<string> {
			return new Set((items || []).filter((item: BlockItem) => item.type === 'id').map((item: BlockItem) => item.value));
		}
		hasBlockedId(ucid: any, blockedIds: Set<string> | null = null): boolean {
			return blockedIds ? blockedIds.has(ucid) : this.storage.all().some((item: BlockItem) => item.type === 'id' && item.value === ucid);
		}
		getHandleStatus(handle: any, blockedIds: Set<string> | null = null) {
			const pair = this.pairStore.getPair(handle);
			if (!pair) return { code: 'handle-only', pair: null };
			if (pair.status === 'mismatch') return { code: 'mismatch', pair };
			if (pair.status === 'unverified' || !pair.ucid) return { code: 'unverified', pair };
			if (!this.hasBlockedId(pair.ucid, blockedIds)) return { code: 'handle-only', pair };
			if (pair.status === 'stale') return { code: 'stale', pair };
			return { code: 'paired', pair };
		}
		getSummary() {
			this.pairStore.refreshStatuses();
			const revision = `${this.storage._revision}:${this.pairStore._revision}:${this.settings?.isHandleCaseSensitive?.()}`;
			const cacheable = this.storage._revision !== undefined && this.pairStore._revision !== undefined;
			if (cacheable && this._summaryRevision === revision) return { ...this._summaryCache };
			const allItems = this.storage.all();
			const blockedIds = this.getBlockedIdSet(allItems);
			const summary = {
				handles: 0,
				paired: 0,
				handleOnly: 0,
				stale: 0,
				mismatch: 0,
				unverified: 0,
				pairNeeded: 0
			};
			for (const handle of allItems.filter((item: BlockItem) => item.type === 'handle').map((item: BlockItem) => item.value)) {
				summary.handles += 1;
				const status = this.getHandleStatus(handle, blockedIds).code;
				if (status === 'paired') summary.paired += 1;
				else if (status === 'stale') summary.stale += 1;
				else if (status === 'mismatch') summary.mismatch += 1;
				else if (status === 'unverified') summary.unverified += 1;
				else summary.handleOnly += 1;
			}
			summary.pairNeeded = summary.handleOnly + summary.unverified;
			if (cacheable) {
				this._summaryRevision = revision;
				this._summaryCache = summary;
			}
			return summary;
		}
		shouldNotify(summary = this.getSummary()) {
			if (!this.pairStore.isUcidDetectionEnabled()) return false;
			if (!summary.stale && !summary.mismatch) return false;
			const lastCheckAt = this.pairStore.getLastPairCheckAt();
			if (lastCheckAt && (Date.now() - lastCheckAt) < PAIR_NOTICE_COOLDOWN_MS) return false;
			const dismissedAt = this.pairStore.getNotificationDismissedAt();
			return !dismissedAt || (Date.now() - dismissedAt) >= PAIR_NOTICE_COOLDOWN_MS;
		}
		dismissNotification() {
			this.pairStore.dismissNotification();
		}
		collectHandleArtifactIds(handles: string[]): Set<string> {
			const ids = new Set<string>();
			if (!handles.length) return ids;
			const caseSensitive = this.settings.isHandleCaseSensitive();
			const excluded = new Set(handles.map(handle => getHandleCompareKey(handle, caseSensitive)));
			const retainedIds = new Set<string>();
			for (const pair of this.pairStore.allStoredPairs() as PairRecord[]) {
				if (!pair.ucid) continue;
				if (excluded.has(getHandleCompareKey(pair.handle, caseSensitive))) ids.add(pair.ucid);
				else retainedIds.add(pair.ucid);
			}
			for (const ucid of retainedIds) ids.delete(ucid);
			return ids;
		}
		manualRunRequiresApi(mode: 'create' | 'update', selectedHandles?: string[]): boolean {
			const apiForCreate = this.settings.getPairLookupMethod('create') === 'api';
			const apiForUpdate = this.settings.getPairLookupMethod('update') === 'api';
			if (!apiForCreate && !apiForUpdate) return false;
			const blockedIds = this.getBlockedIdSet();
			return (selectedHandles ?? this.getBlockedHandles()).some((handle: string) => {
				if (mode === 'create') {
					const code = this.getHandleStatus(handle, blockedIds).code;
					if (code !== 'handle-only' && code !== 'unverified') return false;
				} else if (!selectedHandles && !this._shouldRefreshHandle(handle, { blockedIds })) return false;
				return this.pairStore.getPair(handle)?.ucid ? apiForUpdate : apiForCreate;
			});
		}
		async createMissingPairs(options: any = {}) {
			const handles = this.getBlockedHandles().filter((handle: string) => {
				const code = this.getHandleStatus(handle).code;
				return code === 'handle-only' || code === 'unverified';
			});
			this.logger?.debug?.('Pair creation selection prepared', { eligible: handles.length });
			return this._processHandles(handles, options);
		}
		async createPairsForHandles(handles: any[], { automatic = false, stage = 'create', signal = null }: { automatic?: boolean; stage?: 'create' | 'onBlock'; signal?: AbortSignal | null } = {}) {
			const filtered = (handles || []).filter(handle => {
				const code = this.getHandleStatus(handle).code;
				return code === 'handle-only' || code === 'unverified';
			});
			this.logger?.debug?.('Pair creation selection prepared', { requested: handles?.length || 0, eligible: filtered.length, stage, automatic });
			return this._processHandles(filtered, { automatic, stage, signal });
		}
		_shouldRefreshHandle(handle: any, { includeMissing = true, blockedIds = null }: { includeMissing?: boolean; blockedIds?: Set<string> | null } = {}) {
			const existing = this.pairStore.getPair(handle);
			const intervalSeconds = this.settings?.getPairRefreshIntervalSeconds?.() ?? 600;
			if (existing?.verifiedAt && intervalSeconds > 0 && Date.now() - existing.verifiedAt < intervalSeconds * 1000) return false;
			const status = this.getHandleStatus(handle, blockedIds).code;
			if (status === 'paired') return true;
			if (status === 'handle-only') return includeMissing;
			return status === 'stale' || status === 'mismatch' || status === 'unverified';
		}
		async updatePairs({ includeMissing = true, signal = null }: { includeMissing?: boolean; signal?: AbortSignal | null } = {}): Promise<PairRunStats> {
			const handles: string[] = [];
			const skipped: PairRunItem[] = [];
			for (const handle of this.getBlockedHandles()) {
				const hasPair = !!this.pairStore.getPair(handle);
				if (!includeMissing && !hasPair) continue;
				if (this._shouldRefreshHandle(handle, { includeMissing })) handles.push(handle);
				else skipped.push({
					handle,
					outcome: 'skipped',
					message: t('pairSkippedFresh')
				});
			}
			this.logger?.debug?.('Pair update selection prepared', { eligible: handles.length, skipped: skipped.length, reason: 'refresh-interval' });
			if (!handles.length) {
				return {
					created: 0,
					refreshed: 0,
					mismatches: 0,
					failed: 0,
					addedIds: 0,
					skipped: skipped.length,
					items: skipped
				};
			}
			const stats = await this._processHandles(handles, { update: true, signal });
			stats.skipped += skipped.length;
			stats.items.push(...skipped);
			return stats;
		}
		async updatePairsForHandles(handles: any[], { signal = null }: { signal?: AbortSignal | null } = {}) {
			return this._processHandles(handles || [], { update: true, signal });
		}
		_lookupError(code: 'timeout' | 'cancelled', cause?: unknown) {
			const error = new Error(code === 'timeout' ? t('pairLookupTimeout') : t('pairLookupCancelled'), { cause });
			(error as any).code = code;
			return error;
		}
		async _fetchWithTimeout(input: RequestInfo | URL, method: 'text' | 'json', signal: AbortSignal | null = null) {
			if (signal?.aborted) throw this._lookupError('cancelled');
			const controller = new AbortController();
			let timer: ReturnType<typeof setTimeout> | undefined;
			let cancel: (() => void) | undefined;
			const cancelled = new Promise<never>((_, reject) => {
				cancel = () => {
					reject(this._lookupError('cancelled'));
					controller.abort();
				};
				signal?.addEventListener('abort', cancel, { once: true });
			});
			const timeout = new Promise<never>((_, reject) => {
				timer = setTimeout(() => {
					reject(this._lookupError('timeout'));
					controller.abort();
				}, this._lookupTimeoutMs);
			});
			const request = async () => {
				const response = await fetch(input, { cache: 'no-store', referrerPolicy: 'no-referrer', signal: controller.signal });
				if (method === 'text') return { response, body: response.ok ? await response.text() : '' };
				let body = null;
				try { body = await response.json(); } catch (error) { if ((error as any)?.code) throw error; }
				return { response, body };
			};
			try {
				return await Promise.race([request(), timeout, cancelled]);
			} finally {
				clearTimeout(timer);
				if (cancel) signal?.removeEventListener('abort', cancel);
			}
		}
		async _withLookupSlot<T>(lookup: () => Promise<T>, signal: AbortSignal | null = null): Promise<T> {
			while (this._activeLookups >= (this.settings?.isLowPerformanceMode?.() ? 1 : PAIR_LOOKUP_CONCURRENCY)) {
				if (signal?.aborted) throw this._lookupError('cancelled');
				await new Promise<void>((resolve, reject) => {
					let removeAbortListener = () => {};
					const resume = () => { removeAbortListener(); resolve(); };
					if (signal) {
						const abort = () => { removeAbortListener(); reject(this._lookupError('cancelled')); };
						signal.addEventListener('abort', abort, { once: true });
						removeAbortListener = () => signal.removeEventListener('abort', abort);
					}
					this._lookupWaiters.push(resume);
				});
			}
			if (signal?.aborted) throw this._lookupError('cancelled');
			this._activeLookups++;
			try { return await lookup(); }
			finally {
				this._activeLookups--;
				for (const resume of this._lookupWaiters.splice(0)) resume();
			}
		}
		_recordPersistenceFailure(stats: PairRunStats, handle: string | null, error: unknown, direction?: PairRunItem['direction'], trace?: PairLogTrace) {
			this.logger?.warn?.('Pair persistence failed', { direction, ...trace });
			stats.persistenceFailures = (stats.persistenceFailures || 0) + 1;
			stats.failed += 1;
			if (handle) stats.items.push({ handle, outcome: 'failed', ...(direction ? { direction } : {}), message: error instanceof Error ? error.message : String(error) });
		}
		_pairsForRule(rule: string, storedPairs: PairRecord[] = this.pairStore.allStoredPairs()): PairRecord[] {
			const exact = storedPairs.filter(pair => pair.handle === rule);
			if (exact.length || this.settings.isHandleCaseSensitive()) return exact;
			const key = getHandleCompareKey(rule);
			return storedPairs.filter(pair => getHandleCompareKey(pair.handle) === key && !this.storage.getHandleRuleRevision(pair.handle));
		}
		_saveResolvedPair(stats: PairRunStats, job: PairJob, existing: PairRecord | null, next: PairRecord, pairRevision: string, trace: PairLogTrace) {
			const { handle, rule, revision } = job;
			const direction = existing?.ucid ? 'ucid-to-handle' : 'handle-to-ucid';
			const ruleState = this.storage.refreshForHandleRule(rule, revision);
			if (ruleState === 'failed' || (ruleState === 'current' && !this.pairStore.refreshFromStorage())) {
				this._recordPersistenceFailure(stats, handle, 'Unable to refresh pairing storage.', direction, trace);
				return false;
			}
			const currentItems: BlockItem[] = this.storage.allStoredRules();
			const storedPairs: PairRecord[] = this.pairStore.allStoredPairs();
			const candidates = this._pairsForRule(rule, storedPairs);
			const currentPair = candidates.length === 1 ? candidates[0] : null;
			if (ruleState === 'stale' || currentPair?.handle !== existing?.handle || currentPair?.ucid !== existing?.ucid
				|| this.pairStore.getPairRevision(handle) !== pairRevision) {
				stats.skipped += 1;
				stats.items.push({ handle, outcome: 'skipped', direction, message: t('pairChangedDuringLookup') });
				this.logger?.debug?.('Pair item skipped before save', { direction, ...trace, reason: 'state-changed' });
				return false;
			}
			const destination = this.storage.getHandleRuleRevision(next.handle)
				? this._pairsForRule(next.handle, storedPairs)
				: storedPairs.filter(pair => pair.handle === next.handle);
			if (destination.some(pair => pair.handle !== existing?.handle && pair.ucid !== next.ucid)) throw new Error(t('pairHandleConflict'));
			const nextItems: BlockItem[] = currentItems.map((item: BlockItem) => item.type === 'handle' && item.value === rule ? { type: 'handle', value: next.handle } : item);
			const addedId = !this.hasBlockedId(next.ucid);
			if (addedId) nextItems.push({ type: 'id', value: next.ucid });
			const result = this.storage.saveWithPairs(nextItems, 'rename', () => this.pairStore.replacePairs(existing ? [existing.handle] : [], [next]), true);
			if (!result.ok) {
				this._recordPersistenceFailure(stats, handle, result.error || 'Pair change could not be synchronized.', direction, trace);
				return false;
			}
			if (addedId) stats.addedIds += 1;
			return true;
		}
		_flushRefreshes(pending: PendingRefresh[], stats: PairRunStats, cancelled: boolean) {
			const batch = pending.splice(0);
			if (!batch.length) return;
			const direction = 'ucid-to-handle';
			const eligible: PendingRefresh[] = [];
			let unsettled = batch;
			try {
				if (!cancelled && !this.storage.refreshFromStorage()) {
					throw new Error('Unable to refresh pairing storage.');
				}
				const head = cancelled ? null : this.pairStore.readJournalState().raw;
				const storedPairs = cancelled ? [] : this.pairStore.allStoredPairs();
				const blockedIds = this.getBlockedIdSet();
				for (const entry of batch) {
					const { job, next, pairRevision, cacheKey } = entry;
					const candidates = this._pairsForRule(job.rule, storedPairs);
					if (!cancelled && this.storage.hasHandleRuleRevision(job.rule, job.revision)
						&& this.pairStore.getPairRevision(job.handle) === pairRevision
						&& candidates.length === 1 && candidates[0].handle === next.handle
						&& candidates[0].ucid === next.ucid && blockedIds.has(next.ucid)) {
						eligible.push(entry);
						continue;
					}
					this._lookupCache.delete(cacheKey);
					stats.skipped++;
					stats.items.push({ handle: job.handle, direction, outcome: 'skipped', message: t(cancelled ? 'pairLookupCancelled' : 'pairChangedDuringLookup') });
				}
				unsettled = eligible;
				if (!eligible.length) return;
				const result = this.pairStore.refreshVerifiedPairs(eligible.map(entry => entry.next),
					() => this.storage.isLoadedSnapshotCurrent() && this.pairStore.isSnapshotCurrent(head));
				if (!result.ok) throw result.error || new Error('Unable to save pairing metadata.');
			} catch (error) {
				for (const { job, cacheKey, trace } of unsettled) {
					this._lookupCache.delete(cacheKey);
					this._recordPersistenceFailure(stats, job.handle, error, direction, trace);
				}
				return;
			}
			for (const { job, next, trace, startedAt } of eligible) {
				stats.refreshed++;
				stats.items.push({ handle: job.handle, outcome: 'updated', direction, ucid: next.ucid });
				this.logger?.debug?.('Pair item completed', { direction, ...trace, outcome: 'updated', elapsedMs: Date.now() - startedAt });
			}
		}
		async _processHandles(handles: any[], { update = false, automatic = false, stage = 'create', signal = null }: { update?: boolean; automatic?: boolean; stage?: 'create' | 'onBlock'; signal?: AbortSignal | null } = {}): Promise<PairRunStats> {
			const caseSensitive = this.settings.isHandleCaseSensitive();
			const rules = new Map<string | null, string>(this.getBlockedHandles().map((handle: string) => [getHandleCompareKey(handle, caseSensitive), handle]));
			const jobs = new Map<string, PairJob>();
			for (const requested of handles || []) {
				const handle = sanitizeHandle(requested);
				const key = getHandleCompareKey(handle, caseSensitive);
				if (!handle || !key) continue;
				const rule = this.storage.getHandleRuleRevision(handle) ? handle : rules.get(key);
				if (!rule || jobs.has(rule)) continue;
				const revision = this.storage.getHandleRuleRevision(rule);
				if (revision) jobs.set(rule, { handle, rule, revision });
			}
			const uniqueHandles = Array.from(jobs.values());
			if (this._busy) this.logger?.debug?.('Pair batch queued', { mode: update ? 'update' : 'create', stage, automatic });
			while (this._busy) {
				if (signal?.aborted) throw this._lookupError('cancelled');
				if (!signal) await this._idlePromise;
				else await new Promise<void>((resolve, reject) => {
					const abort = () => { signal.removeEventListener('abort', abort); reject(this._lookupError('cancelled')); };
					signal.addEventListener('abort', abort, { once: true });
					this._idlePromise.then(() => { signal.removeEventListener('abort', abort); resolve(); });
				});
			}
			if (signal?.aborted) throw this._lookupError('cancelled');
			this._busy = true;
			let resolveIdle: () => void = () => {};
			this._idlePromise = new Promise<void>(resolve => { resolveIdle = resolve; });
			const stats: PairRunStats = { created: 0, refreshed: 0, mismatches: 0, failed: 0, addedIds: 0, skipped: 0, items: [], persistenceFailures: 0 };
			const run = ++this._runSequence;
			const startedAt = Date.now();
			try {
				this.logger?.debug?.('Pair batch started', { run, total: uniqueHandles.length, mode: update ? 'update' : 'create', stage, automatic });
				const pending: PendingRefresh[] = [];
				let nextIndex = 0;
				const processNext = async (worker: number) => {
					while (nextIndex < uniqueHandles.length) {
						if (signal?.aborted || ((worker > 0 || automatic) && this.settings.isLowPerformanceMode())) {
							this.logger?.debug?.('Pair worker stopped', { run, worker, reason: signal?.aborted ? 'cancelled' : 'low-performance-mode' });
							return;
						}
						const trace: PairLogTrace = { run, item: ++nextIndex, total: uniqueHandles.length };
						const job = uniqueHandles[trace.item - 1];
						const { handle, rule, revision } = job;
						if (!this.pairStore.refreshFromStorage()) {
							this._recordPersistenceFailure(stats, handle, 'Unable to refresh pairing storage.', undefined, trace);
							continue;
						}
						const candidates = this._pairsForRule(rule);
						const existing = candidates.length === 1 ? candidates[0] : null;
						if (!this.storage.hasHandleRuleRevision(rule, revision)
							|| (!update && existing && (existing.status === 'mismatch'
								|| (existing.ucid && existing.status !== 'unverified' && this.hasBlockedId(existing.ucid))))) {
							stats.skipped += 1;
							stats.items.push({ handle, outcome: 'skipped', message: t('pairChangedDuringLookup') });
							this.logger?.debug?.('Pair item skipped before lookup', { ...trace, reason: 'state-changed' });
							continue;
						}
						const pairRevision = this.pairStore.getPairRevision(handle);
						const direction = existing?.ucid ? 'ucid-to-handle' : 'handle-to-ucid';
						const alreadyBlocked = existing?.ucid && this.hasBlockedId(existing.ucid);
						const itemStartedAt = Date.now();
						try {
							const refresh = !!existing?.ucid;
							const lookupStage = refresh ? 'update' : update ? 'create' : stage;
							const cacheKey = this._lookupCacheKey(refresh ? existing.ucid : handle, lookupStage);
							this.logger?.debug?.('Pair item started', { direction, ...trace });
							const resolved = await this._withLookupSlot(() => refresh
								? this.resolveUcidToHandle(existing.ucid, { force: true, signal, trace })
								: this.resolveHandleToUcid(handle, { force: update, stage: update ? 'create' : stage, signal, trace }), signal);
							if (signal?.aborted) throw this._lookupError('cancelled');
							const nextHandle = refresh ? sanitizeHandle(resolved.handle) : rule;
							if (!nextHandle || !isChannelId(resolved.ucid) || (refresh && resolved.ucid !== existing.ucid)) throw new Error(t('pairLookupFailed'));
							const next: PairRecord = { handle: nextHandle, ucid: resolved.ucid, verifiedAt: Date.now(), status: 'verified', source: resolved.source, lastResolvedUcid: resolved.ucid, lastError: null };
							if (alreadyBlocked && existing?.handle === rule && next.handle === rule && existing.ucid === next.ucid) {
								pending.push({ job, next, pairRevision, cacheKey, trace, startedAt: itemStartedAt });
								if (pending.length === PAIR_LOOKUP_CONCURRENCY) this._flushRefreshes(pending, stats, false);
								continue;
							}
							if (!this._saveResolvedPair(stats, job, existing, next, pairRevision, trace)) {
								this._lookupCache.delete(cacheKey);
								continue;
							}
							if (existing?.ucid) stats.refreshed += 1;
							else stats.created += 1;
							stats.items.push({ handle, outcome: existing?.ucid ? 'updated' : 'created', direction, ucid: next.ucid });
							this.logger?.debug?.('Pair item completed', { direction, ...trace, outcome: existing?.ucid ? 'updated' : 'created', elapsedMs: Date.now() - itemStartedAt });
						} catch (error) {
							const code = (error as any)?.code;
							stats.failed += 1;
							stats.items.push({ handle, outcome: 'failed', direction, ucid: existing?.ucid || undefined, message: error instanceof Error ? error.message : String(error), reason: code === 'timeout' || code === 'cancelled' ? code : 'network' });
							this.logger?.debug?.('Pair item failed', { direction, ...trace, reason: logFailureReason(error), elapsedMs: Date.now() - itemStartedAt });
							if (code === 'cancelled') return;
						}
					}
				};
				await Promise.all(Array.from({ length: Math.min(this.settings.isLowPerformanceMode() ? 1 : PAIR_LOOKUP_CONCURRENCY, uniqueHandles.length) }, (_: unknown, worker: number) => processNext(worker)));
				this._flushRefreshes(pending, stats, !!signal?.aborted);
				const order = new Map(uniqueHandles.map(({ handle }, index) => [handle, index]));
				stats.items.sort((left, right) => (order.get(left.handle) ?? 0) - (order.get(right.handle) ?? 0));
			} finally {
				this._busy = false;
				this._idlePromise = null;
				resolveIdle();
				if (!signal?.aborted && !stats.persistenceFailures && (!automatic || stats.items.length) && !this.storage.hasPendingProjection?.()) {
					const result = this.pairStore.setLastPairCheckAt(Date.now());
					if (!result.ok) this._recordPersistenceFailure(stats, null, result.error);
					const statuses = this.pairStore.refreshStatuses();
					if (!statuses.ok) this._recordPersistenceFailure(stats, null, statuses.error);
				}
				this.logger?.debug?.('Pair batch finished', { run, total: uniqueHandles.length, created: stats.created, refreshed: stats.refreshed, failed: stats.failed, skipped: stats.skipped, persistenceFailures: stats.persistenceFailures || 0, cancelled: !!signal?.aborted, elapsedMs: Date.now() - startedAt });
			}
			return stats;
		}
		async testApiKey({ signal = null }: { signal?: AbortSignal | null } = {}): Promise<ApiTestResult> {
			const apiKey = this.apiConfig.getApiKey();
			if (!apiKey) {
				return {
					checkedAt: Date.now(),
					ok: false,
					category: 'invalid',
					httpStatus: null
				};
			}
			try {
				const url = new URL('https://www.googleapis.com/youtube/v3/channels');
				url.searchParams.set('part', 'id');
				url.searchParams.set('id', 'UC_x5XG1OV2P6uZZ5FSM9Ttw');
				url.searchParams.set('key', apiKey);
				url.searchParams.set('hl', getLang() === 'ko-kr' ? 'ko' : 'en');
				const { response, body: payload } = await this._fetchWithTimeout(url.toString(), 'json', signal);
				return {
					checkedAt: Date.now(),
					ok: response.ok,
					category: response.ok ? 'ok' : classifyApiFailure(response.status, payload?.error?.errors?.[0]?.reason),
					httpStatus: response.status
				};
			} catch (error) {
				const reason = logFailureReason(error);
				return {
					checkedAt: Date.now(),
					ok: false,
					category: reason === 'network-or-response' ? 'network' : reason,
					httpStatus: null
				};
			}
		}
		_lookupCacheKey(identifier: string, stage: PairLookupStage): string {
			return JSON.stringify([stage, this.settings.getPairLookupMethod(stage), stage === 'update' ? identifier : getHandleCompareKey(identifier, this.settings.isHandleCaseSensitive())]);
		}
		async _resolveChannel(identifier: string, stage: PairLookupStage, force: boolean, signal: AbortSignal | null, trace?: PairLogTrace): Promise<{ ucid: string; handle: string; source: string }> {
			if (signal?.aborted) throw this._lookupError('cancelled');
			const method: PairLookupMethod = this.settings.getPairLookupMethod(stage);
			const context = { direction: stage === 'update' ? 'ucid-to-handle' : 'handle-to-ucid', method, stage, ...trace, request: ++this._requestSequence };
			const startedAt = Date.now();
			const signature = JSON.stringify([this.settings.getState().pairLookup, this.settings.getPairRefreshIntervalSeconds(), this.settings.isHandleCaseSensitive()]);
			const apiKey = this.apiConfig.getApiKey();
			if (signature !== this._lookupSignature || apiKey !== this._cachedApiKey) {
				this._lookupCache.clear(); this._lookupSignature = signature; this._cachedApiKey = apiKey;
			}
			const key = this._lookupCacheKey(identifier, stage);
			const cached = this._lookupCache.get(key);
			const interval = this.settings.getPairRefreshIntervalSeconds();
			if (!force && cached && interval > 0 && Date.now() - cached.checkedAt < interval * 1000) {
				this.logger?.debug?.('Pair lookup cache hit', context);
				return cached.result;
			}
			this.logger?.debug?.('Pair lookup started', context);
			try {
				let result;
				if (method !== 'api') {
					this.logger?.debug?.('Pair page request started', context);
					try { result = await this._resolveChannelFromPage(identifier, stage === 'update', signal, context); }
					catch (error) {
						this.logger?.debug?.('Pair page request failed', { ...context, reason: logFailureReason(error), fallbackAvailable: method === 'page-api' && !!apiKey });
						if ((error as any)?.code === 'cancelled' || signal?.aborted) throw this._lookupError('cancelled', error);
						if (method !== 'page-api' || !apiKey) {
							const wrapped = new Error((error instanceof Error ? error.message : String(error)) + ' ' + t('handleLookupRetryWithApi'), { cause: error });
							if ((error as any)?.code) (wrapped as any).code = (error as any).code;
							throw wrapped;
						}
						this.logger?.debug?.('Pair API fallback started', context);
					}
				}
				if (!result) {
					this.logger?.debug?.('Pair API request started', context);
					result = await this._resolveChannelFromApi(identifier, stage === 'update', signal, context);
				}
				if (signal?.aborted) throw this._lookupError('cancelled');
				this._lookupCache.delete(key);
				this._lookupCache.set(key, { checkedAt: Date.now(), result });
				while (this._lookupCache.size > PAIR_LOOKUP_CACHE_LIMIT) this._lookupCache.delete(this._lookupCache.keys().next().value);
				this.logger?.debug?.('Pair lookup completed', { ...context, source: result.source, elapsedMs: Date.now() - startedAt });
				return result;
			} catch (error) {
				this.logger?.debug?.('Pair lookup failed', { ...context, reason: logFailureReason(error), elapsedMs: Date.now() - startedAt });
				throw error;
			}
		}
		async resolveHandleToUcid(handle: string, { force = false, stage = 'create', signal = null, trace }: { force?: boolean; stage?: 'create' | 'onBlock'; signal?: AbortSignal | null; trace?: PairLogTrace } = {}) {
			const normalized = sanitizeHandle(handle);
			if (!normalized) throw new Error(t('pairLookupNoUcid'));
			return this._resolveChannel(normalized, stage, force, signal, trace);
		}
		async resolveUcidToHandle(ucid: string, { force = false, signal = null, trace }: { force?: boolean; signal?: AbortSignal | null; trace?: PairLogTrace } = {}) {
			if (!isChannelId(ucid)) throw new Error(t('pairLookupNoUcid'));
			return this._resolveChannel(ucid, 'update', force, signal, trace);
		}
		_readChannelMetadata(html: string) {
			const assignment = /(?:var\s+)?ytInitialData\s*=\s*|window\["ytInitialData"\]\s*=\s*/g;
			const match = assignment.exec(html);
			if (!match) throw new Error(t('pairLookupFailed'));
			const start = html.indexOf('{', assignment.lastIndex);
			let depth = 0, quoted = false, escaped = false;
			for (let index = start; index >= 0 && index < html.length; index++) {
				const character = html[index];
				if (quoted) {
					if (escaped) escaped = false;
					else if (character === '\\') escaped = true;
					else if (character === '"') quoted = false;
				} else if (character === '"') quoted = true;
				else if (character === '{') depth++;
				else if (character === '}' && --depth === 0) {
					return JSON.parse(html.slice(start, index + 1))?.metadata?.channelMetadataRenderer;
				}
			}
			throw new Error(t('pairLookupFailed'));
		}
		async _resolveChannelFromPage(identifier: string, reverse: boolean, signal: AbortSignal | null = null, context: Record<string, unknown> = {}) {
			const path = reverse ? '/channel/' + encodeURIComponent(identifier) : '/@' + encodeURIComponent(identifier.slice(1));
			const { response, body: html } = await this._fetchWithTimeout('https://www.youtube.com' + path, 'text', signal);
			this.logger?.debug?.('Pair page response received', { ...context, status: response.status });
			if (!response.ok) throw new Error(t('pairLookupFailed') + ' (' + response.status + ')');
			let metadata;
			try { metadata = this._readChannelMetadata(html); }
			catch (error) {
				this.logger?.debug?.('Pair page metadata rejected', { ...context, reason: 'invalid-channel-metadata' });
				throw error;
			}
			const ucid = metadata?.externalId;
			const urls = [metadata?.vanityChannelUrl, ...(Array.isArray(metadata?.ownerUrls) ? metadata.ownerUrls : [])];
			const handles = urls.flatMap((value: any) => {
				try {
					const url = new URL(value, 'https://www.youtube.com');
					if (url.hostname !== 'www.youtube.com' && url.hostname !== 'youtube.com') return [];
					const match = /^\/@([^/?#]+)\/?$/.exec(url.pathname);
					return match ? ['@' + decodeURIComponent(match[1])] : [];
				} catch { return []; }
			});
			const handle = handles[0];
			if (!isChannelId(ucid) || (reverse && (ucid !== identifier || !sanitizeHandle(handle))) || (!reverse && (!handle || getHandleCompareKey(handle, false) !== getHandleCompareKey(identifier, false)))) {
				this.logger?.debug?.('Pair page metadata rejected', { ...context, reason: 'invalid-channel-metadata' });
				throw new Error(t('pairLookupFailed'));
			}
			return { ucid, handle, source: 'youtube-channel-page' };
		}
		async _resolveChannelFromApi(identifier: string, reverse: boolean, signal: AbortSignal | null = null, context: Record<string, unknown> = {}) {
			const apiKey = this.apiConfig.getApiKey();
			if (!apiKey) {
				this.logger?.debug?.('Pair API key unavailable', context);
				throw new Error(t('apiKeyRequired'));
			}
			const url = new URL('https://www.googleapis.com/youtube/v3/channels');
			url.searchParams.set('part', reverse ? 'id,snippet' : 'id');
			url.searchParams.set(reverse ? 'id' : 'forHandle', identifier);
			url.searchParams.set('key', apiKey);
			url.searchParams.set('hl', getLang() === 'ko-kr' ? 'ko' : 'en');
			const { response, body: payload } = await this._fetchWithTimeout(url.toString(), 'json', signal).catch((error: unknown) => {
				const reason = logFailureReason(error);
				if (reason !== 'network-or-response') throw this._lookupError(reason);
				throw new Error(formatApiTestResult('network', null));
			});
			this.logger?.debug?.('Pair API response received', { ...context, status: response.status });
			if (!response.ok) throw new Error(formatApiTestResult(classifyApiFailure(response.status, payload?.error?.errors?.[0]?.reason), response.status));
			const channel = payload?.items?.[0];
			const ucid = channel?.id;
			const handle = reverse ? sanitizeHandle(channel?.snippet?.customUrl) : identifier;
			if (!isChannelId(ucid) || !handle || (reverse && ucid !== identifier)) {
				this.logger?.debug?.('Pair API metadata rejected', { ...context, reason: reverse && ucid !== identifier ? 'response-id-mismatch' : 'invalid-channel-metadata' });
				throw new Error(t('pairLookupFailed'));
			}
			return { ucid, handle, source: 'youtube-data-api-v3' };
		}
	}
