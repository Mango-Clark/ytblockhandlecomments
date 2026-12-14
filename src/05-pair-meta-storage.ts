import { isValidV3Snapshot } from './04c-storage-v3-schema.ts';
import type { PairJournalSnapshot } from './04f-storage-v3-pairs.ts';
import { GMBackedStore } from './03a-gm-backed-store.ts';
import {
	PAIR_STALE_MS,
	getHandleCompareKey,
	isChannelId,
	sanitizeHandle,
	type LooseObject,
	type PairRecord,
	type PairStatus,
	type PersistenceResult,
	type SettingsLike
} from './02-utils-i18n.ts';

const pairObject = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const pairClock = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) < Number.MAX_SAFE_INTEGER;
const pairRevision = (value: unknown): boolean => pairObject(value) && pairClock(value.clock) && typeof value.writer === 'string';
function isJournalPairSource(raw: unknown): boolean {
	if (raw === undefined) return true;
	if (!pairObject(raw) || ![undefined, 1, 2].includes(raw.version) || !Array.isArray(raw.pairs)) return false;
	const pair = (item: unknown) => pairObject(item) && !!sanitizeHandle(item.handle)
		&& [item.ucid ?? item.uid, item.lastResolvedUcid ?? item.lastResolvedUid].every(id => id == null || id === '' || isChannelId(id))
		&& (item.verifiedAt == null || (pairClock(item.verifiedAt) && item.verifiedAt > 0));
	if (!raw.pairs.every(pair) || (raw.updatedAt !== undefined && !pairClock(raw.updatedAt))) return false;
	if (raw.sync === undefined) return true;
	const sync = raw.sync;
	return pairObject(sync) && Object.keys(sync).every(key => ['clock', 'clear', 'pairs', 'scalars'].includes(key)) && pairClock(sync.clock) && (sync.clear == null || pairRevision(sync.clear))
		&& pairObject(sync.pairs) && Object.entries(sync.pairs).every(([key, entry]) => !!key && pairObject(entry)
			&& pairRevision(entry.revision) && (entry.deleted === undefined || typeof entry.deleted === 'boolean') && (entry.item == null ? entry.deleted === true : pair(entry.item)))
		&& pairObject(sync.scalars) && Object.entries(sync.scalars).every(([name, entry]) => ['enableUcidDetection', 'enableUidDetection', 'lastPairCheckAt', 'pairNotificationDismissedAt'].includes(name)
			&& pairObject(entry) && pairRevision(entry.revision) && Object.hasOwn(entry, 'value'));
}

	/* ----------------------------------------------------------
	 * 4. Pair metadata storage
	 * ---------------------------------------------------------- */
	export class PairMetaStorage extends GMBackedStore {
		declare settings: SettingsLike;
		declare KEY: string;
		declare _revision: number;
		declare _pairIndex: Map<string | null, PairRecord>;
		declare _pairIndexCaseSensitive: boolean | null;
		declare _state: any;
		declare _nextStatusAt: number;
		declare _writerId: string;
		declare _clock: number;
		declare _clearRevision: any;
		declare _pairEntries: Record<string, any>;
		declare _scalarEntries: Record<string, any>;
		constructor(settings: SettingsLike) {
			super();
			this.settings = settings;
			this.KEY = 'pair_meta_v1';
			this._lastSaveError = null;
			this._revision = 0;
			this._writerId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
			this._clock = 0;
			this._clearRevision = null;
			this._pairEntries = {};
			this._scalarEntries = {};
			this._pairIndex = new Map();
			this._pairIndexCaseSensitive = null;
			this._state = this._init();
			this._rebuildPairIndex();
		}
		_defaultState(): LooseObject {
			return {
				version: 2,
				enableUcidDetection: false,
				lastPairCheckAt: null,
				pairNotificationDismissedAt: null,
				pairs: []
			};
		}
		_normalizeStatus(pair: Partial<PairRecord>, now = Date.now()): PairStatus {
			if (pair.status === 'mismatch') return 'mismatch';
			if (pair.status === 'unverified') return 'unverified';
			if (!pair.ucid) return 'unverified';
			const verifiedAt = pair.verifiedAt;
			if (!Number.isFinite(verifiedAt) || !verifiedAt || verifiedAt <= 0) return 'unverified';
			return now - verifiedAt >= PAIR_STALE_MS ? 'stale' : 'verified';
		}
		_normalizePair(raw: any, now = Date.now()): PairRecord | null {
			const handle = sanitizeHandle(raw?.handle);
			if (!handle) return null;
			const channelId = Object.prototype.hasOwnProperty.call(raw || {}, 'ucid') ? raw.ucid : raw?.uid;
			const ucid = isChannelId(channelId) ? String(channelId).trim() : '';
			const verifiedAt = Number.isFinite(raw?.verifiedAt) && raw.verifiedAt > 0 ? raw.verifiedAt : null;
			const source = typeof raw?.source === 'string' && raw.source.trim() ? raw.source.trim() : 'unknown';
			const resolvedId = Object.prototype.hasOwnProperty.call(raw || {}, 'lastResolvedUcid') ? raw.lastResolvedUcid : raw?.lastResolvedUid;
			const lastResolvedUcid = isChannelId(resolvedId) ? String(resolvedId).trim() : null;
			const lastError = typeof raw?.lastError === 'string' && raw.lastError.trim() ? raw.lastError.trim() : null;
			const normalized: PairRecord = {
				handle,
				ucid,
				verifiedAt,
				status: raw?.status || (ucid ? 'verified' : 'unverified'),
				source,
				lastResolvedUcid,
				lastError
			};
			normalized.status = this._normalizeStatus(normalized, now);
			return normalized;
		}
		_normalizeState(raw: any, caseSensitive = this.settings?.isHandleCaseSensitive?.() || false) {
			const src = raw && typeof raw === 'object' ? raw : {};
			const next = {
				version: 2,
				enableUcidDetection: !!(Object.prototype.hasOwnProperty.call(src, 'enableUcidDetection') ? src.enableUcidDetection : src.enableUidDetection),
				lastPairCheckAt: Number.isFinite(src.lastPairCheckAt) ? src.lastPairCheckAt : null,
				pairNotificationDismissedAt: Number.isFinite(src.pairNotificationDismissedAt)
					? src.pairNotificationDismissedAt
					: null,
				pairs: [] as PairRecord[]
			};
			const dedup = new Map();
			for (const pair of Array.isArray(src.pairs) ? src.pairs : []) {
				const normalized = this._normalizePair(pair);
				if (normalized) dedup.set(getHandleCompareKey(normalized.handle, caseSensitive), normalized);
			}
			next.pairs = Array.from(dedup.values());
			return next;
		}
		_init() {
			const result = this._readGM<any>(this.KEY, null);
			const raw = result.value;
			if (result.status === 'present' && (!raw || typeof raw !== 'object' || Array.isArray(raw))) this._markGMReadInvalid(this.KEY, raw);
			const state = this._normalizeState(raw);
			this._hydrateSync(raw, state);
			this._state = state;
			this._rebuildFromSync();
			if (raw && typeof raw === 'object' && Array.isArray(raw.pairs) && raw.version !== 2 && isJournalPairSource(raw)) {
				const head = this._readGM<unknown>('blocked_v3', undefined);
				if (head.status === 'missing' || (isValidV3Snapshot(head.value) && !head.value.bridge.operation)) this._setGM(this.KEY, this._snapshot());
			}
			return this._state;
		}
		_compareRevision(a: any, b: any) {
			if (!a) return -1;
			if (!b) return 1;
			if (a.clock !== b.clock) return a.clock > b.clock ? 1 : -1;
			return String(a.writer || '').localeCompare(String(b.writer || ''));
		}
		_nextRevision() {
			this._clock = Math.max(this._clock, Date.now()) + 1;
			return { clock: this._clock, writer: this._writerId };
		}
		_normalizeRevision(value: any, fallback = 0) {
			return value && Number.isFinite(value.clock)
				? { clock: Number(value.clock), writer: String(value.writer || '') }
			: { clock: fallback, writer: '' };
		}
		_pairKey(handle: any, caseSensitive = this.settings?.isHandleCaseSensitive?.() || false) {
			return getHandleCompareKey(handle, caseSensitive) || '';
		}
		_hydrateSync(raw: any, state: any, caseSensitive?: boolean) {
			const sync = raw?.sync && typeof raw.sync === 'object' ? raw.sync : {};
			const fallback = Number(raw?.updatedAt) || 0;
			this._clock = Math.max(this._clock, Number(sync.clock) || 0, fallback);
			this._clearRevision = sync.clear ? this._normalizeRevision(sync.clear) : null;
			this._pairEntries = {};
			for (const [key, value] of Object.entries(sync.pairs || {})) {
				const entry: any = value;
				this._pairEntries[key] = {
					revision: this._normalizeRevision(entry?.revision, fallback),
					deleted: !!entry?.deleted,
					item: entry?.item ? this._normalizePair(entry.item) : undefined
				};
			}
			const representedHandles = new Set(Object.values(this._pairEntries).map(entry => entry.item?.handle));
			for (const pair of state.pairs as PairRecord[]) {
				if (representedHandles.has(pair.handle)) continue;
				const key = this._pairKey(pair.handle, caseSensitive);
				if (!this._pairEntries[key]) this._pairEntries[key] = { revision: this._normalizeRevision(null, fallback), deleted: false, item: pair };
				else if (!this._pairEntries[key].item) this._pairEntries[key].item = pair;
			}
			this._scalarEntries = {};
			for (const name of ['enableUcidDetection', 'lastPairCheckAt', 'pairNotificationDismissedAt']) {
				const entry: any = sync.scalars?.[name] ?? (name === 'enableUcidDetection' ? sync.scalars?.enableUidDetection : undefined);
				this._scalarEntries[name] = {
					revision: this._normalizeRevision(entry?.revision, fallback),
					value: entry && Object.prototype.hasOwnProperty.call(entry, 'value') ? entry.value : state[name]
				};
			}
			for (const entry of [...Object.values(this._pairEntries), ...Object.values(this._scalarEntries)]) {
				this._clock = Math.max(this._clock, entry.revision.clock);
			}
			this._clock = Math.max(this._clock, this._clearRevision?.clock || 0);
		}
		_orderedEntries(entries: Record<string, any>) {
			return Object.fromEntries(Object.keys(entries).sort().map(key => [key, entries[key]]));
		}
		_snapshot() {
			return {
				version: 2,
				enableUcidDetection: !!this._state.enableUcidDetection,
				lastPairCheckAt: this._state.lastPairCheckAt,
				pairNotificationDismissedAt: this._state.pairNotificationDismissedAt,
				pairs: this._state.pairs,
				sync: {
					clock: this._clock,
					clear: this._clearRevision,
					pairs: this._orderedEntries(this._pairEntries),
					scalars: this._orderedEntries(this._scalarEntries)
				}
			};
		}
		_rebuildPairIndex() {
			const caseSensitive = this.settings?.isHandleCaseSensitive?.() || false;
			this._pairIndex = new Map(this._state.pairs.map((pair: PairRecord) => [
				getHandleCompareKey(pair.handle, caseSensitive),
				pair
			]));
			this._pairIndexCaseSensitive = caseSensitive;
			this._nextStatusAt = Infinity;
			for (const pair of this._state.pairs as PairRecord[]) {
				if (pair.status === 'verified' && pair.verifiedAt) this._nextStatusAt = Math.min(this._nextStatusAt, pair.verifiedAt + PAIR_STALE_MS);
			}
		}
		_setLocalState(state: any) {
			if (this._statesEqual(this._state, state)) return;
			this._state = state;
			this._revision += 1;
			this._rebuildPairIndex();
		}
		allStoredPairs(): PairRecord[] {
			const pairs: PairRecord[] = [];
			for (const entry of Object.values(this._pairEntries) as any[]) {
				if (entry.deleted || !entry.item || this._compareRevision(entry.revision, this._clearRevision) <= 0) continue;
				const normalized = this._normalizePair(entry.item);
				if (normalized) pairs.push(normalized);
			}
			return pairs;
		}
		_matchingPairs(): PairRecord[] {
			const dedup = new Map<string, PairRecord>();
			for (const pair of this.allStoredPairs()) dedup.set(this._pairKey(pair.handle), pair);
			return Array.from(dedup.values()).sort((left, right) => this._pairKey(left.handle).localeCompare(this._pairKey(right.handle)));
		}
		_refreshMatching() {
			if (this._pairIndexCaseSensitive === !!this.settings?.isHandleCaseSensitive?.()) return;
			this._state = { ...this._state, pairs: this._matchingPairs() };
			this._rebuildPairIndex();
		}
		_rebuildFromSync() {
			const state = {
				version: 2,
				enableUcidDetection: !!this._scalarEntries.enableUcidDetection?.value,
				lastPairCheckAt: Number.isFinite(this._scalarEntries.lastPairCheckAt?.value) ? this._scalarEntries.lastPairCheckAt.value : null,
				pairNotificationDismissedAt: Number.isFinite(this._scalarEntries.pairNotificationDismissedAt?.value)
					? this._scalarEntries.pairNotificationDismissedAt.value
					: null,
				pairs: this._matchingPairs()
			};
			this._setLocalState(state);
		}
		_statesEqual(a: any, b: any) {
			if (a === b) return true;
			if (!a || !b) return false;
			if (a.enableUcidDetection !== b.enableUcidDetection) return false;
			if ((a.lastPairCheckAt || null) !== (b.lastPairCheckAt || null)) return false;
			if ((a.pairNotificationDismissedAt || null) !== (b.pairNotificationDismissedAt || null)) return false;
			if (!Array.isArray(a.pairs) || !Array.isArray(b.pairs) || a.pairs.length !== b.pairs.length) return false;
			for (let i = 0; i < a.pairs.length; i++) {
				const A = a.pairs[i];
				const B = b.pairs[i];
				if (!A || !B) return false;
				if (
					A.handle !== B.handle ||
					A.ucid !== B.ucid ||
					(A.verifiedAt || null) !== (B.verifiedAt || null) ||
					A.status !== B.status ||
					A.source !== B.source ||
					(A.lastResolvedUcid || null) !== (B.lastResolvedUcid || null) ||
					(A.lastError || null) !== (B.lastError || null)
				) return false;
			}
			return true;
		}
		private _previewPairWrite?: (snapshot: PairJournalSnapshot) => void;
		journalSnapshot(): PairJournalSnapshot {
			return {
				clear: this._clearRevision,
				entries: Object.entries(this._pairEntries).map(([key, entry]) => ({ key, revision: entry.revision, deleted: entry.deleted, item: entry.item || null }))
			};
		}
		previewPairWrite(change: () => PersistenceResult<unknown>): PairJournalSnapshot {
			let target = this.journalSnapshot();
			this._previewPairWrite = snapshot => { target = snapshot; };
			try {
				const result = change();
				if (!result.ok) throw result.error || new Error('Unable to plan pair change');
				return target;
			} finally { this._previewPairWrite = undefined; }
		}
		readJournalState(caseSensitive?: boolean) {
			const result = this._readGM<any>(this.KEY, undefined);
			if (result.status === 'failed') throw result.error;
			const raw = result.value;
			if (!isJournalPairSource(raw)) throw new Error('Invalid pair metadata');
			const state = this._normalizeState(raw, caseSensitive);
			this._hydrateSync(raw, state, caseSensitive);
			this._rebuildFromSync();
			return { raw, snapshot: this.journalSnapshot() };
		}
		isSnapshotCurrent(raw: unknown): boolean {
			const head = this._readGM<unknown>(this.KEY, undefined);
			return head.status !== 'failed' && JSON.stringify(head.value) === JSON.stringify(raw);
		}
		writeJournalTarget(target: PairJournalSnapshot, raw: unknown): boolean {
			const result = this._readGM<unknown>(this.KEY, undefined);
			if (result.status === 'failed' || JSON.stringify(result.value) !== JSON.stringify(raw)) return false;
			const entries = Object.fromEntries(target.entries.map(entry => [entry.key, { revision: entry.revision, deleted: entry.deleted, item: entry.item || undefined }]));
			const clock = target.entries.reduce((highest, entry) => Math.max(highest, entry.revision.clock), Math.max(this._clock, target.clear?.clock || 0));
			const snapshot = { ...this._snapshot(), sync: { ...this._snapshot().sync, clock, clear: target.clear, pairs: entries } };
			const pairs = target.entries.filter(entry => !entry.deleted && entry.item && (!target.clear || this._compareRevision(entry.revision, target.clear) > 0));
			snapshot.pairs = pairs.map(entry => entry.item);
			return this._setGM(this.KEY, snapshot);
		}
		_saveState(nextState: any, options: { pairChanges?: Array<{ key: string; item?: PairRecord; deleted?: boolean }>; clearPairs?: boolean; scalars?: string[]; canWrite?: () => boolean } = {}): PersistenceResult<any> {
			if (!this._previewPairWrite) {
				const head = this._readGM<unknown>('blocked_v3', undefined);
				if (head.status === 'failed' || (head.status === 'present' && (!isValidV3Snapshot(head.value) || head.value.bridge.operation))) {
					return this._result(false, head.error || new Error('A block-list change is awaiting recovery'));
				}
			}
			const normalized = this._normalizeState(nextState);
			const metadataChange = !!options.clearPairs || !!options.pairChanges?.length;
			if (this._statesEqual(this._state, normalized) && !metadataChange) {
				this._setLocalState(normalized);
				return { ok: true, value: this.getState() };
			}
			const previousState = this._state;
			const previousClock = this._clock;
			const previousClear = this._clearRevision;
			const previousPairs = this._pairEntries;
			const previousScalars = this._scalarEntries;
			const revision = this._nextRevision();
			this._state = normalized;
			this._pairEntries = { ...this._pairEntries };
			this._scalarEntries = { ...this._scalarEntries };
			for (const name of options.scalars || []) this._scalarEntries[name] = { revision, value: (normalized as any)[name] };
			for (const change of options.pairChanges || []) {
				if (this._previewPairWrite && change.deleted && !change.item && !this._pairEntries[change.key]) continue;
				this._pairEntries[change.key] = { revision, deleted: !!change.deleted, item: change.item };
			}
			if (options.clearPairs) this._clearRevision = revision;
			const preview = this._previewPairWrite;
			if (preview) preview(this.journalSnapshot());
			const snapshot = preview ? null : this._snapshot();
			const conflict = !preview && options.canWrite && !options.canWrite();
			if (conflict) this._lastSaveError = new Error('Pairing state changed before save');
			if (preview || conflict || !this._setGM(this.KEY, snapshot)) {
				this._state = previousState;
				this._clock = previousClock;
				this._clearRevision = previousClear;
				this._pairEntries = previousPairs;
				this._scalarEntries = previousScalars;
				this._rebuildPairIndex();
				return { ok: !!preview, value: this.getState(), error: preview ? undefined : this.getLastSaveError() };
			}
			this._revision += 1;
			this._rebuildPairIndex();
			return { ok: true, value: this.getState() };
		}
		getState() {
			this._refreshMatching();
			return { ...this._state, pairs: this._state.pairs.map((pair: PairRecord) => ({ ...pair })) };
		}
		setAllLocal(state: any) {
			const normalized = this._normalizeState(state);
			this._hydrateSync(state, normalized);
			this._setLocalState(normalized);
			return this.getState();
		}
		_compareSyncEntry(left: any, right: any) {
			const revision = this._compareRevision(left?.revision, right?.revision);
			if (revision) return revision;
			return JSON.stringify(left || null).localeCompare(JSON.stringify(right || null));
		}
		mergeRemote(raw: any) {
			if (!this.getReadStatus().ok) return false;
			if (!raw || (raw.version != null && ![1, 2].includes(raw.version)) || !Array.isArray(raw.pairs)) return false;
			this._refreshMatching();
			const localSnapshot = JSON.stringify(this._snapshot());
			const localState = this._state;
			const localRevision = this._revision;
			const localClock = this._clock;
			const localClear = this._clearRevision;
			const localPairs = this._pairEntries;
			const localScalars = this._scalarEntries;
			const remoteState = this._normalizeState(raw);
			this._hydrateSync(raw, remoteState);
			const remoteClock = this._clock;
			const remoteClear = this._clearRevision;
			const remotePairs = this._pairEntries;
			const remoteScalars = this._scalarEntries;
			this._clock = Math.max(localClock, remoteClock);
			this._clearRevision = this._compareRevision(localClear, remoteClear) >= 0 ? localClear : remoteClear;
			this._pairEntries = {};
			for (const key of new Set([...Object.keys(localPairs), ...Object.keys(remotePairs)])) {
				const local = localPairs[key];
				const remote = remotePairs[key];
				this._pairEntries[key] = this._compareSyncEntry(local, remote) >= 0 ? local : remote;
			}
			for (const [key, entry] of Object.entries(this._pairEntries)) {
				if (this._compareRevision((entry as any).revision, this._clearRevision) <= 0) delete this._pairEntries[key];
			}
			this._scalarEntries = {};
			for (const name of ['enableUcidDetection', 'lastPairCheckAt', 'pairNotificationDismissedAt']) {
				const local = localScalars[name];
				const remote = remoteScalars[name];
				if (name === 'lastPairCheckAt' || name === 'pairNotificationDismissedAt') {
					const localValue = Number.isFinite(local?.value) ? local.value : 0;
					const remoteValue = Number.isFinite(remote?.value) ? remote.value : 0;
					this._scalarEntries[name] = remoteValue > localValue || (remoteValue === localValue && this._compareSyncEntry(local, remote) < 0) ? remote : local;
				} else {
					this._scalarEntries[name] = this._compareSyncEntry(local, remote) >= 0 ? local : remote;
				}
			}
			this._rebuildFromSync();
			const changed = JSON.stringify(this._snapshot()) !== localSnapshot;
			if (!changed) return false;
			if (!this._setGM(this.KEY, this._snapshot())) {
				this._state = localState;
				this._revision = localRevision;
				this._clock = localClock;
				this._clearRevision = localClear;
				this._pairEntries = localPairs;
				this._scalarEntries = localScalars;
				this._rebuildPairIndex();
				return false;
			}
			return true;
		}
		refreshStatuses(): PersistenceResult<any> {
			this._refreshMatching();
			if (Date.now() >= this._nextStatusAt) return this._saveState(this._state);
			return { ok: true, value: this.getState() };
		}
		_result(ok: boolean, error?: unknown): PersistenceResult<any> {
			return { ok, value: this.getState(), ...(error ? { error } : {}) };
		}
		isUcidDetectionEnabled() {
			return !!this._state.enableUcidDetection;
		}
		setUcidDetectionEnabled(enabled: any) {
			this._refreshMatching();
			return this._saveState({ ...this._state, enableUcidDetection: !!enabled }, { scalars: ['enableUcidDetection'] });
		}
		getLastPairCheckAt() {
			return this._state.lastPairCheckAt;
		}
		setLastPairCheckAt(ts: any) {
			this._refreshMatching();
			const next = Number.isFinite(ts) ? Math.max(this._state.lastPairCheckAt || 0, ts) : this._state.lastPairCheckAt;
			return this._saveState({ ...this._state, lastPairCheckAt: next || null }, { scalars: ['lastPairCheckAt'] });
		}
		getNotificationDismissedAt() {
			return this._state.pairNotificationDismissedAt;
		}
		dismissNotification(ts = Date.now()) {
			this._refreshMatching();
			const next = Math.max(this._state.pairNotificationDismissedAt || 0, Number.isFinite(ts) ? ts : Date.now());
			return this._saveState({
				...this._state,
				pairNotificationDismissedAt: next
			}, { scalars: ['pairNotificationDismissedAt'] });
		}
		allPairs() {
			this._refreshMatching();
			return this._state.pairs.map((pair: PairRecord) => ({ ...pair }));
		}
		getPair(handle: any): PairRecord | null {
			this._refreshMatching();
			const normalized = this._pairKey(handle);
			if (!normalized) return null;
			return this._pairIndex.get(normalized) || null;
		}
		refreshFromStorage(): boolean {
			const result = this._readGM<any>(this.KEY, null);
			if (result.status === 'failed') return false;
			this._lastSaveError = null;
			if (result.status === 'present') {
				if (!result.value || !Array.isArray(result.value.pairs) || (result.value.version != null && ![1, 2].includes(result.value.version))) return false;
				this.mergeRemote(result.value);
			}
			return !this.getLastSaveError();
		}
		getPairRevision(handle: string): string {
			const key = this._pairKey(handle);
			return JSON.stringify(Object.keys(this._pairEntries).sort().flatMap(storedKey => {
				const entry = this._pairEntries[storedKey];
				const entryKey = entry.item ? this._pairKey(entry.item.handle) : storedKey;
				return entryKey === key ? [[storedKey, entry.revision, entry.deleted]] : [];
			}));
		}
		_pairDeletionChanges(keys: Set<string>) {
			const tombstones = new Map<string, PairRecord | undefined>();
			for (const key of keys) {
				const entry = this._pairEntries[key];
				const storedKey = this._pairKey(entry?.item?.handle);
				const matches = keys.has(storedKey);
				// An older case-insensitive slot can still hold a different active spelling.
				if (storedKey && !matches && !entry.deleted && this._compareRevision(entry.revision, this._clearRevision) > 0) continue;
				tombstones.set(key, matches ? entry?.item : undefined);
			}
			for (const [key, entry] of Object.entries(this._pairEntries)) {
				if (keys.has(this._pairKey(entry.item?.handle))) tombstones.set(key, entry.item);
			}
			return Array.from(tombstones, ([key, item]: [string, PairRecord | undefined]) => ({ key, item, deleted: true }));
		}
		replacePair(previousHandle: string, pair: PairRecord) {
			this._refreshMatching();
			const normalized = this._normalizePair(pair);
			if (!normalized) return this._result(false, new Error('Invalid pair metadata'));
			const nextKey = this._pairKey(normalized.handle);
			const keys = new Set([this._pairKey(previousHandle), nextKey].filter(Boolean));
			const changes = this._pairDeletionChanges(keys);
			const writeKey = changes.some(change => change.key === nextKey) ? nextKey : 'h:' + normalized.handle;
			return this._saveState({
				...this._state,
				pairs: this._state.pairs.filter((item: PairRecord) => !keys.has(this._pairKey(item.handle))).concat(normalized)
			}, { pairChanges: [...changes.filter(change => change.key !== writeKey), { key: writeKey, item: normalized }] });
		}
		refreshVerifiedPairs(pairs: PairRecord[], canWrite: () => boolean) {
			const updates = new Map(pairs.map(pair => [pair.handle, pair]));
			const changes: Array<{ key: string; item: PairRecord }> = [];
			for (const [key, entry] of Object.entries(this._pairEntries)) {
				const item = updates.get(entry.item?.handle);
				if (item && !entry.deleted && this._compareRevision(entry.revision, this._clearRevision) > 0) {
					changes.push({ key, item });
				}
			}
			const visible = this._state.pairs.map((pair: PairRecord) => updates.get(pair.handle) || pair);
			return this._saveState({ ...this._state, pairs: visible }, { pairChanges: changes, canWrite });
		}
		replacePairs(handles: string[], pairs: PairRecord[]) {
			this._refreshMatching();
			const normalized = pairs.map(pair => this._normalizePair(pair));
			if (normalized.some(pair => !pair || !pair.ucid)) return this._result(false, new Error('Invalid pair metadata'));
			const targets = new Set([...handles, ...pairs.map(pair => pair.handle)]);
			const changes: Array<{ key: string; item?: PairRecord; deleted?: boolean }> = [];
			for (const [key, entry] of Object.entries(this._pairEntries) as Array<[string, any]>) {
				if (entry.item && targets.has(entry.item.handle)) changes.push({ key, item: entry.item, deleted: true });
			}
			const updates = (normalized as PairRecord[]).map(item => {
				let key = 'h:' + item.handle;
				while (this._pairEntries[key]?.item && this._pairEntries[key].item.handle !== item.handle) key += '#';
				return { key, item };
			});
			const updateKeys = new Set(updates.map(item => item.key));
			return this._saveState({ ...this._state, pairs: this._state.pairs.filter((item: PairRecord) => !targets.has(item.handle)).concat(normalized) }, { pairChanges: [...changes.filter(change => !updateKeys.has(change.key)), ...updates] });
		}

		upsertPair(pair: any) {
			return this.replacePair(pair?.handle, pair);
		}
		removePair(handle: any) {
			if (!this._pairKey(handle)) return this._result(false, new Error('Invalid pair handle'));
			return this.removePairs([handle]);
		}
		removePairs(handles: any[]) {
			this._refreshMatching();
			const keys = new Set<string>((handles || []).map(handle => this._pairKey(handle)).filter(Boolean));
			if (!keys.size) return this._result(true);
			return this._saveState({
				...this._state,
				pairs: this._state.pairs.filter((pair: PairRecord) => !keys.has(this._pairKey(pair.handle)))
			}, { pairChanges: this._pairDeletionChanges(keys) });
		}
		clearPairs() {
			this._refreshMatching();
			return this._saveState({ ...this._state, pairs: [] }, { clearPairs: true });
		}
	}

