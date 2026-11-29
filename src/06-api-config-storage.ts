import { GMBackedStore } from './03a-gm-backed-store.ts';
import {
	type ApiTestResult,
	type LooseObject,
	type PersistenceResult
} from './02-utils-i18n.ts';

	/* ----------------------------------------------------------
	 * 5. API config storage
	 * ---------------------------------------------------------- */
	export class ApiConfigStorage extends GMBackedStore {
		declare KEY: string;
		declare _state: any;
		private _keyRevision = 0;
		constructor() {
			super();
			this.KEY = 'youtube_data_api_v3_config';
			this._lastSaveError = null;
			this._state = this._init();
		}
		_defaultState(): LooseObject {
			return { version: 2, apiKey: '', lastTestResult: null, quotaFailureCount: 0, lastQuotaFailureAt: null };
		}
		_normalizeTestResult(raw: any): ApiTestResult | null {
			if (!raw || typeof raw !== 'object') return null;
			const category = ['ok', 'invalid', 'quota', 'forbidden', 'network', 'unknown'].includes(raw.category)
				? raw.category
				: 'unknown';
			return {
				checkedAt: Number.isFinite(raw.checkedAt) ? raw.checkedAt : Date.now(),
				ok: !!raw.ok,
				category,
				httpStatus: Number.isFinite(raw.httpStatus) ? raw.httpStatus : null,
				message: typeof raw.message === 'string' && raw.message.trim()
					? raw.message.trim()
					: (category === 'ok' ? 'OK' : 'Unknown')
			};
		}
		_normalizeApiKey(value: any): string {
			let text = String(value || '').trim();
			try {
				const url = new URL(text);
				text = url.searchParams.get('key') || '';
			} catch { }
			return text.replace(/\s+/g, '');
		}
		_normalizeState(raw: any) {
			const src = raw && typeof raw === 'object' ? raw : {};
			return {
				version: 2,
				apiKey: this._normalizeApiKey(src.apiKey),
				lastTestResult: this._normalizeTestResult(src.lastTestResult),
				quotaFailureCount: Number.isFinite(src.quotaFailureCount) && src.quotaFailureCount > 0
					? Math.floor(src.quotaFailureCount)
					: 0,
				lastQuotaFailureAt: Number.isFinite(src.lastQuotaFailureAt) ? src.lastQuotaFailureAt : null
			};
		}
		_init() {
			const result = this._readGM(this.KEY, null);
			if (result.status === 'present' && (!result.value || typeof result.value !== 'object' || Array.isArray(result.value))) this._markGMReadInvalid(this.KEY, result.value);
			return this._normalizeState(result.value);
		}
		getState() {
			return { ...this._state };
		}
		setAllLocal(state: any) {
			return this._applyState(this._normalizeState(state));
		}
		private _applyState(next: ReturnType<ApiConfigStorage['_normalizeState']>) {
			if (this._state.apiKey !== next.apiKey) this._keyRevision += 1;
			this._state = next;
			return this.getState();
		}
		_saveState(nextState: any): PersistenceResult<any> {
			const normalized = this._normalizeState(nextState);
			const sameResult = JSON.stringify(this._state.lastTestResult) === JSON.stringify(normalized.lastTestResult);
			if (
				this._state.apiKey === normalized.apiKey &&
				sameResult &&
				this._state.quotaFailureCount === normalized.quotaFailureCount &&
				(this._state.lastQuotaFailureAt || null) === (normalized.lastQuotaFailureAt || null)
			) {
				this._state = normalized;
				return { ok: true, value: this.getState() };
			}
			if (!this._setGM(this.KEY, normalized)) return { ok: false, value: this.getState(), error: this.getLastSaveError() };
			return { ok: true, value: this._applyState(normalized) };
		}
		getKeyRevision() {
			return this._keyRevision;
		}
		hasApiKey() {
			return !!this._state.apiKey;
		}
		getApiKey() {
			return this._state.apiKey;
		}
		getLastTestResult() {
			return this._state.lastTestResult ? { ...this._state.lastTestResult } : null;
		}
		getQuotaGuidance() {
			if (this._state.quotaFailureCount < 2 || !this._state.lastQuotaFailureAt) return null;
			return {
				count: this._state.quotaFailureCount,
				lastFailureAt: this._state.lastQuotaFailureAt,
				resetAt: this._state.lastQuotaFailureAt + 24 * 60 * 60 * 1000
			};
		}
		setApiKey(apiKey: any) {
			const nextKey = this._normalizeApiKey(apiKey);
			return this._saveState({
				...this._state,
				apiKey: nextKey,
				lastTestResult: this._state.apiKey === nextKey ? this._state.lastTestResult : null,
				quotaFailureCount: this._state.apiKey === nextKey ? this._state.quotaFailureCount : 0,
				lastQuotaFailureAt: this._state.apiKey === nextKey ? this._state.lastQuotaFailureAt : null
			});
		}
		clearApiKey() {
			return this._saveState({ ...this._state, apiKey: '', lastTestResult: null, quotaFailureCount: 0, lastQuotaFailureAt: null });
		}
		setLastTestResult(result: any, keyRevision?: number): PersistenceResult<any> & { discarded?: boolean } {
			if (keyRevision !== undefined) {
				if (keyRevision === this._keyRevision) {
					// A remote write can reach storage before its listener runs.
					const current = this._readGM(this.KEY, null);
					if (current.status === 'failed') return { ok: false, value: this.getState(), error: current.error };
					this.setAllLocal(current.value);
				}
				if (keyRevision !== this._keyRevision) return { ok: true, discarded: true, value: this.getState() };
			}
			const normalized = this._normalizeTestResult(result);
			const quotaFailureCount = normalized?.category === 'quota'
				? this._state.quotaFailureCount + 1
				: (normalized?.ok ? 0 : this._state.quotaFailureCount);
			return this._saveState({
				...this._state,
				lastTestResult: normalized,
				quotaFailureCount,
				lastQuotaFailureAt: normalized?.category === 'quota' ? normalized.checkedAt : this._state.lastQuotaFailureAt
			});
		}
		clearLastTestResult() {
			return this._saveState({ ...this._state, lastTestResult: null, quotaFailureCount: 0, lastQuotaFailureAt: null });
		}
	}

