import { isValidLegacyHandles, isValidStoredRule, isValidV1Snapshot, isValidV2Snapshot } from './04a-storage-validation.ts';
import { GMBackedStore } from './03a-gm-backed-store.ts';
import {
	getHandleCompareKey,
	getItemKey,
	isChannelId,
	isNonNull,
	sanitizeHandle,
	validateRegexSpec,
	type BlockItem,
	type PersistenceResult,
	type SettingsLike
} from './02-utils-i18n.ts';

type RuleRevision = { clock: number; writer: string };
type RuleChanges = { entries: Map<string, string>; clearRevision: string };

	/* ----------------------------------------------------------
	 * 3. Storage V2 (id/handle/regex) + migration
	 * ---------------------------------------------------------- */
	export class StorageV2 extends GMBackedStore {
		declare settings: SettingsLike;
		declare KEY_LEGACY: string;
		declare KEY_V1: string;
		declare KEY_V2: string;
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
			this.KEY_LEGACY = 'blockedHandles';
			this.KEY_V1 = 'blockedHandles_v1';
			this.KEY_V2 = 'blocked_v2';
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
		_loadLegacy(raw = this._getGM<unknown>(this.KEY_LEGACY, [])) {
			let handles: any[] = [];
			if (Array.isArray(raw)) handles = raw;
			else if (typeof raw === 'string') handles = raw.split(/\s*[,\n]\s*/);
			return handles.map(sanitizeHandle).filter(isNonNull).map((h: string) => ({ type: 'handle', value: h }));
		}
		_loadV1(v = this._getGM<any>(this.KEY_V1, null)) {
			if (!v || typeof v !== 'object' || v.version !== 1 || !Array.isArray(v.handles)) return [];
			return v.handles.map(sanitizeHandle).filter(isNonNull).map((h: string) => ({ type: 'handle', value: h }));
		}
		_loadV2(v = this._getGM<any>(this.KEY_V2, null)) {
			if (!v || typeof v !== 'object' || v.version !== 2 || !Array.isArray(v.items)) return [];
			return v.items.filter((it: any) => it && typeof it.value === 'string' && ['id', 'handle', 'regex'].includes(it.type));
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
				version: 2,
				updatedAt: Date.now(),
				items: this._items,
				sync: { clock: this._clock, clear: this._clearRevision, entries: this._entries }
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
		_validateWritableV2(): boolean {
			if (!this.getReadStatus().ok) return false;
			const current = this._readGM<any>(this.KEY_V2, null);
			if (current.status === 'present' && !isValidV2Snapshot(current.value)) this._markGMReadInvalid(this.KEY_V2, current.value);
			if (!this.getReadStatus().ok) { this._lastSaveError = new Error('Block-list storage could not be read'); return false; }
			return true;
		}
		_saveV2(items: any[], preserveCaseVariants = false): BlockItem[] {
			if (!Array.isArray(items) || !items.every(isValidStoredRule)) { this._lastSaveError = new Error('Invalid block-list rule'); return this._items?.slice() || []; }
			if (!this._validateWritableV2()) return this._items?.slice() || [];
			this._refreshMatching();
			const caseSensitive = preserveCaseVariants || this._isCaseSensitive();
			const unique = this._normalizeItems(items, caseSensitive);
			const previousItems = Array.isArray(this._items) ? this._items : [];
			const previousRules = preserveCaseVariants ? this.allStoredRules() : previousItems;
			if (this._arraysEqual(previousRules, unique)) return unique;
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
			if (!unique.length && previous.size) this._clearRevision = revision;
			for (const [key, item] of next) {
				if (key && !previous.has(key)) {
					previousEntries.set(key, this._entries[key]);
					this._entries[key] = { revision, deleted: false, item };
				}
			}
			if (unique.length) {
				for (const [key, entry] of Object.entries(this._entries)) {
					if (!entry.item || entry.deleted || next.has(key) || this._compareRevision(entry.revision, this._clearRevision) <= 0) continue;
					if (!previous.has(key) && nextComparisonKeys.has(this._comparisonKey(entry.item, caseSensitive))) continue;
					previousEntries.set(key, entry);
					this._entries[key] = { revision, deleted: true, item: entry.item };
				}
			}
			this._items = preserveCaseVariants ? this._normalizeItems(unique) : unique;
			if (!this._setGM(this.KEY_V2, this._snapshot())) {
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
		mergeRemote(raw: any) {
			if (!this.getReadStatus().ok) return false;
			if (!isValidV2Snapshot(raw)) { this._validateWritableV2(); return false; }
			if (!this._validateWritableV2()) return false;
			this._refreshMatching();
			const localEntries = this._entries;
			const localClear = this._clearRevision;
			const localItems = this._items;
			const localClock = this._clock;
			const remoteItems = this._normalizeItems(raw.items, true);
			this._hydrateSync(raw, remoteItems);
			const remoteEntries = this._entries;
			const remoteClear = this._clearRevision;
			this._entries = { ...remoteEntries };
			this._clearRevision = this._compareRevision(localClear, remoteClear) > 0 ? localClear : remoteClear;
			for (const [key, local] of Object.entries(localEntries) as any[]) {
				const remote = this._entries[key];
				if (!remote || this._compareRevision(local.revision, remote.revision) > 0) this._entries[key] = local;
			}
			for (const entry of Object.values(this._entries) as any[]) this._clock = Math.max(this._clock, Number(entry.revision?.clock) || 0);
			this._rebuildItems();
			const changed = this._compareRevision(localClear, remoteClear) > 0 || Object.keys(localEntries).some(key => !remoteEntries[key] || this._compareRevision(localEntries[key].revision, remoteEntries[key].revision) > 0);
			if (changed && (!this._validateWritableV2() || !this._setGM(this.KEY_V2, this._snapshot()))) {
				this._entries = localEntries;
				this._clearRevision = localClear;
				this._items = localItems;
				this._clock = localClock;
				return false;
			}
			const itemsChanged = !this._arraysEqual(localItems, this._items);
			if (itemsChanged) this._revision += 1;
			return changed || itemsChanged;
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
			const v2 = this._readGM<any>(this.KEY_V2, null);
			const raw = v2.value;
			if (v2.status === 'present' && isValidV2Snapshot(raw)) {
				const items = this._normalizeItems(this._loadV2(raw), true);
				this._hydrateSync(raw, items);
				this._rebuildItems();
				return this._items;
			}
			if (v2.status === 'present') { this._markGMReadInvalid(this.KEY_V2, raw); return []; }
			if (v2.status === 'failed') return [];
			const v1 = this._readGM<any>(this.KEY_V1, null);
			const legacy = this._readGM<unknown>(this.KEY_LEGACY, []);
			if (v1.status === 'present' && !isValidV1Snapshot(v1.value)) { this._markGMReadInvalid(this.KEY_V1, v1.value); return []; }
			if (legacy.status === 'present' && !isValidLegacyHandles(legacy.value)) { this._markGMReadInvalid(this.KEY_LEGACY, legacy.value); return []; }
			const migrated = this._saveV2([...this._loadV1(v1.value), ...this._loadLegacy(legacy.value)], true);
			return this._normalizeItems(migrated);
		}
		getHandleRuleRevision(handle: string): RuleRevision | null {
			const entry = this._entries[`h:${handle}`];
			return entry && !entry.deleted && this._compareRevision(entry.revision, this._clearRevision) > 0 ? entry.revision : null;
		}
		hasHandleRuleRevision(handle: string, revision: RuleRevision): boolean {
			return this._compareRevision(this.getHandleRuleRevision(handle), revision) === 0;
		}
		_rawHandleRuleMatches(raw: any, handle: string, revision: RuleRevision): boolean {
			if (raw?.version !== 2 || !Array.isArray(raw.items)) return false;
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
		restoreRules(items: BlockItem[]): boolean { return this._arraysEqual(this._saveV2(items, true), items); }
		refreshFromStorage(accept?: (value: any) => boolean): boolean {
			const result = this._readGM<any>(this.KEY_V2, null);
			if (result.status === 'failed') return false;
			if (result.status === 'present' && !isValidV2Snapshot(result.value)) { this._markGMReadInvalid(this.KEY_V2, result.value); return false; }
			this._lastSaveError = null;
			if (accept && !accept(result.value)) return false;
			if (result.status === 'present') {
				this.mergeRemote(result.value);
			}
			return !this.getLastSaveError();
		}
		captureRuleChanges(previousItems: BlockItem[]): RuleChanges {
			const before = new Set(previousItems.map(getItemKey));
			const after = new Set(this.allStoredRules().map(getItemKey));
			const entries = new Map<string, string>();
			for (const key of new Set([...before, ...after])) {
				if (key && before.has(key) !== after.has(key)) entries.set(key, JSON.stringify(this._entries[key]));
			}
			return { entries, clearRevision: JSON.stringify(this._clearRevision) };
		}
		restoreTouchedItems(previousItems: BlockItem[], { entries, clearRevision }: RuleChanges): PersistenceResult<BlockItem[]> {
			if (!this.refreshFromStorage()) return { ok: false, value: this.all(), error: new Error('Unable to refresh block rules before rollback') };
			if (JSON.stringify(this._clearRevision) !== clearRevision) return { ok: true, value: this.all() };
			const keys = new Set(Array.from(entries).filter(([key, entry]) => JSON.stringify(this._entries[key]) === entry).map(([key]) => key));
			const restored = this.restoreRules([
				...this.allStoredRules().filter(item => !keys.has(getItemKey(item) || '')),
				...previousItems.filter(item => keys.has(getItemKey(item) || ''))
			]);
			return { ok: restored, value: this.all(), error: this.getLastSaveError() };
		}
		setAll(items: any[]) { return this._saveV2(items); }
		setAllPreservingVariantsResult(items: any[]): PersistenceResult<BlockItem[]> {
			if (!Array.isArray(items) || !items.every(isValidStoredRule)) return { ok: false, value: this.all(), error: new Error('Invalid block-list rule') };
			if (!this.getReadStatus().ok) return { ok: false, value: this.all(), error: new Error('Block-list storage could not be read') };
			const normalized = this._normalizeItems(items, true);
			const saved = this._saveV2(normalized, true);
			return { ok: this.getReadStatus().ok && this._arraysEqual(saved, normalized), value: this.all(), error: this.getLastSaveError() };
		}
		setAllResult(items: any[]): PersistenceResult<BlockItem[]> {
			if (!Array.isArray(items) || !items.every(isValidStoredRule)) return { ok: false, value: this.all(), error: new Error('Invalid block-list rule') };
			if (!this.getReadStatus().ok) return { ok: false, value: this.all(), error: new Error('Block-list storage could not be read') };
			this._refreshMatching();
			const normalized = this._normalizeItems(items);
			const changed = !this._arraysEqual(this._items, normalized);
			const value = this._saveV2(items);
			return {
				ok: this.getReadStatus().ok && (!changed || this._arraysEqual(value, normalized)),
				value: this.all(),
				error: this.getLastSaveError()
			};
		}
		addHandle(h: any) {
			const v = sanitizeHandle(h);
			if (!v || !isValidStoredRule({ type: 'handle', value: v })) return false;
			this._refreshMatching();
			const before = this._items.length;
			this._saveV2([...this._items, { type: 'handle', value: v }]);
			return this._items.length > before;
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
			this._saveV2([...this._items, { type: 'regex', value: spec.pattern, flags: spec.flags }]);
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

