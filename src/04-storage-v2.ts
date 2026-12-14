import { pairJournalTarget, preparePairOperation, recoverPairOperation } from './04f-storage-v3-pairs.ts';
import type { PairMetaStorage } from './05-pair-meta-storage.ts';
import type { JournalOperation } from './04b-storage-v3-journal.ts';
import { isValidLegacyHandles, isValidStoredRule, isValidV1Snapshot, isValidV2Snapshot } from './04a-storage-validation.ts';
import { isValidV3Snapshot, type V3Snapshot } from './04c-storage-v3-schema.ts';
import { projectV2, recoverV3Projection, type V3BridgeIO, type V3BridgeResult } from './04d-storage-v3-bridge.ts';
import { initializeV3 } from './04e-storage-v3-initialize.ts';
import { GMBackedStore } from './03a-gm-backed-store.ts';
import {
	getHandleCompareKey,
	getItemKey,
	isChannelId,
	sanitizeHandle,
	validateRegexSpec,
	type BlockItem,
	type PersistenceResult,
	type SettingsLike
} from './02-utils-i18n.ts';

type RuleRevision = { clock: number; writer: string };

	/* ----------------------------------------------------------
	 * 3. Storage V2 (id/handle/regex) + migration
	 * ---------------------------------------------------------- */
	export class StorageV2 extends GMBackedStore {
		declare settings: SettingsLike;
		readonly KEY_V3 = 'blocked_v3';
		private _loadedV3: V3Snapshot | null = null;
		private _projectionStatus: V3BridgeResult['status'] = 'committed';
		private _pairStore?: PairMetaStorage;
		declare _writerId: string;
		declare _clock: number;
		declare _revision: number;
		declare _entries: Record<string, any>;
		declare _clearRevision: any;
		declare _items: BlockItem[];
		declare _matchingCaseSensitive: boolean;
		// v2 schema: { version: 2, updatedAt: number, items: Array<{type:'id'|'handle'|'regex', value:string, flags?:string}> }
		constructor(settings: SettingsLike) {
			super();
			this.settings = settings;
			this._writerId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
			this._lastSaveError = null;
			this._clock = 0;
			this._revision = 0;
			this._entries = {};
			this._clearRevision = null;
			this._matchingCaseSensitive = this._isCaseSensitive();
			this._items = this._init();
		}

		getReadStatus() {
			const status = super.getReadStatus();
			return { ...status, ok: status.ok && status.invalid.length === 0 };
		}
		_isCaseSensitive() { return !!this.settings?.isHandleCaseSensitive?.(); }
		_comparisonKey(item: BlockItem, caseSensitive = this._isCaseSensitive()) {
			return item.type === 'handle' ? `h:${getHandleCompareKey(item.value, caseSensitive)}` : getItemKey(item);
		}
		_refreshMatching() {
			if (this._matchingCaseSensitive === this._isCaseSensitive()) return;
			const previous = this._items;
			this._rebuildItems();
			if (!this._arraysEqual(previous, this._items)) this._revision += 1;
		}
		_compareRevision(a: any, b: any) {
			if (!a) return -1;
			if (!b) return 1;
			if (a.clock !== b.clock) return a.clock > b.clock ? 1 : -1;
			return String(a.writer || '').localeCompare(String(b.writer || ''));
		}
		_nextRevision() {
			const clock = Math.max(this._clock, Date.now()) + 1;
			if (!Number.isSafeInteger(clock) || clock >= Number.MAX_SAFE_INTEGER) throw new Error('Block-list revision exhausted');
			return { clock, writer: this._writerId };
		}
		_normalizeRevision(value: any, fallback = 0) {
			return value && Number.isFinite(value.clock)
				? { clock: Number(value.clock), writer: String(value.writer || '') }
				: { clock: fallback, writer: '' };
		}
		_hydrateSync(raw: any, items: BlockItem[]) {
			const sync = raw?.sync && typeof raw.sync === 'object' ? raw.sync : {};
			this._clock = Math.max(this._clock, Number(sync.clock) || 0, Number(raw?.updatedAt) || 0);
			this._clearRevision = sync.clear ? this._normalizeRevision(sync.clear) : null;
			this._clock = Math.max(this._clock, this._clearRevision?.clock || 0);
			this._entries = {};
			for (const [key, value] of Object.entries(sync.entries || {})) {
				const entry: any = value;
				// Older snapshots may key the same stored spelling differently after a settings change.
				const itemKey = getItemKey(entry?.item) || key;
				const revision = this._normalizeRevision(entry?.revision);
				this._clock = Math.max(this._clock, revision.clock);
				const current = this._entries[itemKey];
				const order = this._compareRevision(revision, current?.revision);
				if (order > 0 || (order === 0 && entry?.deleted)) {
					this._entries[itemKey] = { revision, deleted: !!entry?.deleted, item: entry?.item };
				}
			}
			for (const item of items) {
				const key = getItemKey(item);
				if (key && !this._entries[key]) this._entries[key] = { revision: this._normalizeRevision(null, Number(raw?.updatedAt) || 0), deleted: false, item };
			}
		}
		_snapshot() {
			return {
				version: 3 as const,
				updatedAt: Date.now(),
				items: this._activeItems(),
				bridge: { legacyComplete: true as const, pending: true, operation: null },
				sync: { clock: this._clock, clear: this._clearRevision, entries: { ...this._entries } }
			};
		}
		_activeItems(): BlockItem[] {
			const values: BlockItem[] = [];
			for (const entry of Object.values(this._entries) as any[]) {
				if (entry.deleted || !entry.item || this._compareRevision(entry.revision, this._clearRevision) <= 0) continue;
				values.push(entry.item);
			}
			return values;
		}
		_rebuildItems() {
			this._matchingCaseSensitive = this._isCaseSensitive();
			this._items = this._normalizeItems(this._activeItems(), this._matchingCaseSensitive);
		}
		_normalizeItems(items: any[], caseSensitive = this._isCaseSensitive()): BlockItem[] {
			const normed: BlockItem[] = [];
			for (const it of items || []) {
				if (!it || !it.value) continue;
				if (it.type === 'handle') {
					const h = sanitizeHandle(it.value);
					if (!h || !isValidStoredRule({ type: 'handle', value: h })) continue;
					normed.push({ type: 'handle', value: h });
				} else if (it.type === 'id') {
					const id = String(it.value).trim(); if (!isChannelId(id)) continue; normed.push({ type: 'id', value: id });
				} else if (it.type === 'regex') {
					const spec = validateRegexSpec(it.value, it.flags || '');
					if (spec) normed.push({ type: 'regex', value: spec.pattern, flags: spec.flags });
				}
			}
			// dedupe
			const unique: BlockItem[] = [];
			const seen = new Set<string>();
			for (const it of normed) {
				const key = this._comparisonKey(it, caseSensitive);
				if (!key || seen.has(key)) continue;
				seen.add(key);
				unique.push(it);
			}
			return unique;
		}
		_v3IO(): V3BridgeIO {
			return {
				read: key => {
					const result = this._readGM<unknown>(key, undefined);
					if (result.status === 'failed') throw result.error;
					const validator = key === this.KEY_V3 ? isValidV3Snapshot : key === 'blocked_v2' ? isValidV2Snapshot
						: key === 'blockedHandles_v1' ? isValidV1Snapshot : isValidLegacyHandles;
					if (result.status === 'present' && !validator(result.value)) this._markGMReadInvalid(key);
					return result.value;
				},
				write: (key, value) => {
					if (!this._setGM(key, value)) throw this.getLastSaveError();
				}
			};
		}
		hasPendingProjection() { return this._projectionStatus === 'pending' || this._projectionStatus === 'conflict'; }
		getSynchronizationStatus() { return this._projectionStatus; }
		_loadCurrentV3(accept?: (value: V3Snapshot) => boolean): boolean {
			const io = this._v3IO();
			const prepared = initializeV3(io);
			const projection = prepared.status === 'pending' ? this._recoverV3(io) : prepared;
			const result = this._readGM<unknown>(this.KEY_V3, undefined);
			const raw = result.value;
			if (result.status === 'present' && !isValidV3Snapshot(raw)) this._markGMReadInvalid(this.KEY_V3);
			this._projectionStatus = projection.status;
			this._lastSaveError = projection.status !== 'committed' ? projection.error || new Error('Block-list synchronization incomplete') : null;
			if (!isValidV3Snapshot(raw) || (accept && !accept(raw))) return false;
			if (JSON.stringify(raw) === JSON.stringify(this._loadedV3)) return projection.status === 'committed';
			const before = this._items;
			this._hydrateSync(raw, raw.items);
			this._rebuildItems();
			this._loadedV3 = raw;
			if (!this._arraysEqual(before, this._items)) this._revision += 1;
			return projection.status === 'committed';
		}
		attachPairStore(store: PairMetaStorage) {
			this._pairStore = store;
			if (this._loadedV3?.bridge.operation) this._loadCurrentV3();
		}
		_recoverV3(io: V3BridgeIO) {
			const projection = recoverV3Projection(io);
			const pairStore = this._pairStore;
			if (!pairStore || projection.status !== 'pending' || projection.error) return projection;
			try {
				const snapshot = io.read(this.KEY_V3);
				if (!isValidV3Snapshot(snapshot) || !snapshot.bridge.operation) return projection;
				const matching = () => JSON.stringify(io.read('blocked_v2')) === JSON.stringify(projectV2(snapshot))
					&& JSON.stringify(io.read(this.KEY_V3)) === JSON.stringify(snapshot);
				if (!matching()) return { status: 'conflict' as const };
				const { caseSensitive } = snapshot.bridge.operation;
				const current = pairStore.readJournalState(caseSensitive);
				const decision = recoverPairOperation(snapshot, current.snapshot);
				if (decision.status === 'conflict' || !matching()) return { status: 'conflict' as const };
				if (decision.status === 'apply' && !pairStore.writeJournalTarget(pairJournalTarget(snapshot.bridge.operation), current.raw)) {
					return { status: 'pending' as const, error: pairStore.getLastSaveError() };
				}
				if (!matching()) return { status: 'conflict' as const };
				const applied = pairStore.readJournalState(caseSensitive);
				if (recoverPairOperation(snapshot, applied.snapshot).status !== 'complete') return { status: 'conflict' as const };
				let confirmed = snapshot;
				if (snapshot.bridge.operation.phase === 'prepared') {
					if (!matching()) return { status: 'conflict' as const };
					confirmed = { ...snapshot, bridge: { ...snapshot.bridge, operation: { ...snapshot.bridge.operation, phase: 'pairs-applied' } } };
					io.write(this.KEY_V3, confirmed);
				}
				if (JSON.stringify(io.read('blocked_v2')) !== JSON.stringify(projectV2(confirmed))
					|| JSON.stringify(io.read(this.KEY_V3)) !== JSON.stringify(confirmed)
					|| recoverPairOperation(confirmed, pairStore.readJournalState(caseSensitive).snapshot).status !== 'complete') {
					return { status: 'conflict' as const };
				}
				// Tampermonkey provides no conditional write across the rule and pair keys.
				if (JSON.stringify(io.read(this.KEY_V3)) !== JSON.stringify(confirmed)) return { status: 'conflict' as const };
				const acknowledged = { ...confirmed, bridge: { ...confirmed.bridge, pending: false, operation: null } };
				io.write(this.KEY_V3, acknowledged);
				if (JSON.stringify(io.read(this.KEY_V3)) !== JSON.stringify(acknowledged)) return { status: 'conflict' as const };
				return { status: 'committed' as const };
			} catch (error) { return { status: 'pending' as const, error }; }
		}
		saveWithPairs(items: BlockItem[], kind: JournalOperation['kind'], change: () => PersistenceResult<unknown>, preserveVariants = false): PersistenceResult<BlockItem[]> {
			const store = this._pairStore;
			if (!store) return { ok: false, value: this.all(), error: new Error('Pair store unavailable') };
			this._saveRules(items, preserveVariants, target => {
				const expected = store.journalSnapshot();
				const before = store.readJournalState().snapshot;
				if (JSON.stringify(expected) !== JSON.stringify(before)) throw new Error('Pair metadata changed in another tab');
				return preparePairOperation(this._loadedV3!, target, before, store.previewPairWrite(change), kind, this._isCaseSensitive());
			}, kind === 'clear');
			return { ok: !this.getLastSaveError(), value: this.all(), error: this.getLastSaveError() };
		}
		_validateWritableV3(): boolean {
			const previous = this._loadedV3;
			if (!this._loadCurrentV3() || !this.getReadStatus().ok) return false;
			// Callers may have constructed their replacement against a stale view.
			if (previous && JSON.stringify(previous.sync) !== JSON.stringify(this._loadedV3?.sync)) {
				this._lastSaveError = new Error('Block list changed in another tab');
				return false;
			}
			return true;
		}
		_commitV3(next: V3Snapshot): boolean {
			const io = this._v3IO();
			try {
				if (!this._loadedV3 || JSON.stringify(io.read(this.KEY_V3)) !== JSON.stringify(this._loadedV3)
					|| JSON.stringify(io.read('blocked_v2')) !== JSON.stringify(projectV2(this._loadedV3))) throw new Error('Block-list storage changed before commit');
				const before = JSON.stringify(this._loadedV3);
				if (JSON.stringify(io.read(this.KEY_V3)) !== before) throw new Error('Block list changed in another tab');
				if (!isValidV3Snapshot(next)) throw new Error('Invalid v3 snapshot');
				io.write(this.KEY_V3, next);
			} catch (error) {
				this._lastSaveError = error;
			}
			const stored = this._readGM<unknown>(this.KEY_V3, undefined);
			if (JSON.stringify(stored.value) !== JSON.stringify(next)) {
				if (stored.status === 'failed') this._projectionStatus = 'pending';
				this._lastSaveError ||= new Error('Unable to verify block-list commit');
				return false;
			}
			const projection = this._recoverV3(io);
			this._projectionStatus = projection.status;
			this._lastSaveError = projection.status !== 'committed' ? projection.error || new Error('Block-list synchronization incomplete') : null;
			const head = this._readGM<unknown>(this.KEY_V3, undefined).value;
			this._loadedV3 = isValidV3Snapshot(head) && JSON.stringify(head.sync) === JSON.stringify(next.sync) ? head : next;
			return true;
		}
		_saveRules(items: any[], preserveCaseVariants = false, preparePair?: (snapshot: V3Snapshot) => JournalOperation, clearPairs = false): BlockItem[] {
			if (!Array.isArray(items) || !items.every(isValidStoredRule)) { this._lastSaveError = new Error('Invalid block-list rule'); return this._items?.slice() || []; }
			if (!this._validateWritableV3()) return this._items?.slice() || [];
			this._refreshMatching();
			const caseSensitive = preserveCaseVariants || this._isCaseSensitive();
			const unique = this._normalizeItems(items, caseSensitive);
			const previousItems = Array.isArray(this._items) ? this._items : [];
			const previousRules = preserveCaseVariants ? this.allStoredRules() : previousItems;
			if (!preparePair && this._arraysEqual(previousRules, unique)) return unique;
			// Entries are replaced, never mutated: retain only touched entries for rollback.
			const previousEntries = new Map<string, any>();
			const previousClearRevision = this._clearRevision;
			const previousClock = this._clock;
			const previous = new Set(previousRules.map(getItemKey));
			const next = new Map(unique.map(item => [getItemKey(item), item]));
			const nextComparisonKeys = new Set(unique.map(item => this._comparisonKey(item, caseSensitive)));
			let revision: RuleRevision;
			try { revision = this._nextRevision(); } catch (error) { this._lastSaveError = error; return previousRules.slice(); }
			this._clock = revision.clock;
			const clear = !unique.length && previous.size && (!preparePair || clearPairs);
			if (clear) this._clearRevision = revision;
			for (const [key, item] of next) {
				if (key && !previous.has(key)) {
					previousEntries.set(key, this._entries[key]);
					this._entries[key] = { revision, deleted: false, item };
				}
			}
			if (!clear) {
				for (const [key, entry] of Object.entries(this._entries)) {
					if (!entry.item || entry.deleted || next.has(key) || this._compareRevision(entry.revision, this._clearRevision) <= 0) continue;
					if (!previous.has(key) && nextComparisonKeys.has(this._comparisonKey(entry.item, caseSensitive))) continue;
					previousEntries.set(key, entry);
					this._entries[key] = { revision, deleted: true, item: entry.item };
				}
			}
			this._items = preserveCaseVariants ? this._normalizeItems(unique) : unique;
			let committed = false;
			try {
				const snapshot: V3Snapshot = this._snapshot();
				if (preparePair) snapshot.bridge.operation = preparePair(snapshot);
				committed = this._commitV3(snapshot);
			} catch (error) { this._lastSaveError = error; }
			if (!committed) {
				this._items = previousItems;
				for (const [key, entry] of previousEntries) {
					if (entry === undefined) delete this._entries[key];
					else this._entries[key] = entry;
				}
				this._clearRevision = previousClearRevision;
				this._clock = previousClock;
				return previousRules.slice();
			}
			this._revision += 1;
			return unique;
		}

		setAllLocal(items: any[]) { this._items = this._normalizeItems(items); this._revision += 1; return this.all(); }
		mergeRemote() {
			const revision = this._revision;
			this._loadCurrentV3();
			return revision !== this._revision;
		}

		_arraysEqual(a: BlockItem[], b: BlockItem[]) {
			if (a === b) return true;
			if (!Array.isArray(a) || !Array.isArray(b)) return false;
			if (a.length !== b.length) return false;
			for (let i = 0; i < a.length; i++) {
				const A = a[i], B = b[i];
				if (!A || !B || A.type !== B.type || A.value !== B.value || (A.flags || '') !== (B.flags || '')) return false;
			}
			return true;
		}
		_init() {
			this._items = [];
			this._loadCurrentV3();
			return this._items;
		}
		getHandleRuleRevision(handle: string): RuleRevision | null {
			const entry = this._entries[`h:${handle}`];
			return entry && !entry.deleted && this._compareRevision(entry.revision, this._clearRevision) > 0 ? entry.revision : null;
		}
		hasHandleRuleRevision(handle: string, revision: RuleRevision): boolean {
			return this._compareRevision(this.getHandleRuleRevision(handle), revision) === 0;
		}
		_rawHandleRuleMatches(raw: any, handle: string, revision: RuleRevision): boolean {
			if (raw?.version !== 3 || !Array.isArray(raw.items)) return false;
			if (raw.sync?.clear && this._compareRevision(revision, this._normalizeRevision(raw.sync.clear)) <= 0) return false;
			const key = `h:${handle}`;
			let current = null;
			for (const storedKey of new Set([key, key.toLowerCase()])) {
				const entry = raw.sync?.entries?.[storedKey];
				if (!entry || getItemKey(entry.item) !== key) continue;
				const order = this._compareRevision(this._normalizeRevision(entry.revision), current?.revision);
				if (order > 0 || (order === 0 && entry.deleted)) current = entry;
			}
			if (current) return !current.deleted && this._compareRevision(this._normalizeRevision(current.revision), revision) === 0;
			return this._compareRevision(this._normalizeRevision(null, Number(raw.updatedAt) || 0), revision) === 0
				&& raw.items.some((item: BlockItem) => getItemKey(item) === key);
		}
		refreshForHandleRule(handle: string, revision: RuleRevision): 'current' | 'stale' | 'failed' {
			if (!this.hasHandleRuleRevision(handle, revision)) return 'stale';
			let matches = true;
			// Check the persisted rule before merging a snapshot whose listener may be delayed.
			const refreshed = this.refreshFromStorage(raw => {
				matches = this._rawHandleRuleMatches(raw, handle, revision);
				return matches;
			});
			if (!matches) return 'stale';
			if (!refreshed) return 'failed';
			return this.hasHandleRuleRevision(handle, revision) ? 'current' : 'stale';
		}
		all(): BlockItem[] { this._refreshMatching(); return this._items.slice(); }
		allStoredRules(): BlockItem[] { return this._normalizeItems(this._activeItems(), true); }
		restoreRules(items: BlockItem[]): boolean { return this._arraysEqual(this._saveRules(items, true), items); }
		isLoadedSnapshotCurrent(): boolean {
			const head = this._readGM<unknown>(this.KEY_V3, undefined);
			return head.status === 'present' && JSON.stringify(head.value) === JSON.stringify(this._loadedV3);
		}
		refreshFromStorage(accept?: (value: V3Snapshot) => boolean): boolean {
			return this._loadCurrentV3(accept);
		}
		setAll(items: any[]) { return this._saveRules(items); }
		setAllPreservingVariantsResult(items: any[]): PersistenceResult<BlockItem[]> {
			if (!Array.isArray(items) || !items.every(isValidStoredRule)) return { ok: false, value: this.all(), error: new Error('Invalid block-list rule') };
			if (!this.getReadStatus().ok) return { ok: false, value: this.all(), error: new Error('Block-list storage could not be read') };
			const normalized = this._normalizeItems(items, true);
			const saved = this._saveRules(normalized, true);
			return { ok: this.getReadStatus().ok && !this.getLastSaveError() && this._arraysEqual(saved, normalized), value: this.all(), error: this.getLastSaveError() };
		}
		setAllResult(items: any[]): PersistenceResult<BlockItem[]> {
			if (!Array.isArray(items) || !items.every(isValidStoredRule)) return { ok: false, value: this.all(), error: new Error('Invalid block-list rule') };
			if (!this.getReadStatus().ok) return { ok: false, value: this.all(), error: new Error('Block-list storage could not be read') };
			this._refreshMatching();
			const normalized = this._normalizeItems(items);
			const value = this._saveRules(items);
			return {
				ok: this.getReadStatus().ok && !this.getLastSaveError() && this._arraysEqual(value, normalized),
				value: this.all(),
				error: this.getLastSaveError()
			};
		}
		addHandle(h: any) {
			const v = sanitizeHandle(h);
			if (!v || !isValidStoredRule({ type: 'handle', value: v })) return false;
			this._refreshMatching();
			const before = this.getHandleRuleRevision(v);
			this._saveRules([...this._items, { type: 'handle', value: v }]);
			const after = this.getHandleRuleRevision(v);
			// A durable v3 write can succeed before its v2 projection does.
			if (after?.writer !== this._writerId || this._compareRevision(after, before) <= 0) return false;
			const durable = this._readGM<unknown>(this.KEY_V3, undefined);
			return durable.status === 'present' && this._rawHandleRuleMatches(durable.value, v, after);
		}
		addId(id: any) {
			return this.addIdResult(id).value.added;
		}
		addIdResult(id: any): PersistenceResult<{ items: BlockItem[]; added: boolean }> {
			id = (id || '').trim();
			if (!isChannelId(id)) return { ok: false, value: { items: this.all(), added: false }, error: new Error('Invalid channel ID') };
			this._refreshMatching();
			const before = this._items.length;
			const result = this.setAllResult([...this._items, { type: 'id', value: id }]);
			return { ...result, value: { items: result.value, added: result.value.length > before } };
		}
		addRegex(pattern: any, flags = '') {
			const spec = validateRegexSpec(pattern, flags);
			if (!spec) return false;
			this._refreshMatching();
			const before = this._items.length;
			this._saveRules([...this._items, { type: 'regex', value: spec.pattern, flags: spec.flags }]);
			return this._items.length > before;
		}
		remove(item: BlockItem) {
			return this.removeResult(item).value.removed;
		}
		removeResult(item: BlockItem): PersistenceResult<{ items: BlockItem[]; removed: boolean }> {
			const key = getItemKey(item);
			this._refreshMatching();
			const before = this._items.length;
			const result = this.setAllResult(this._items.filter((it: BlockItem) => {
				const k = getItemKey(it);
				return k !== key;
			}));
			return { ...result, value: { items: result.value, removed: result.value.length < before } };
		}
		clear() { return this.setAllResult([]).ok; }
	}

