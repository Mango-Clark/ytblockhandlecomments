import { getItemKey, isChannelId, sanitizeHandle, validateRegexSpec } from './02-utils-i18n.ts';

const isObject = (value: any): boolean => !!value && typeof value === 'object' && !Array.isArray(value);
const isClock = (value: any): boolean => Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER;
const isRevision = (value: any): boolean => isObject(value) && isClock(value.clock) && typeof value.writer === 'string';
export const isValidStoredKey = (key: string): boolean => {
	if (key.startsWith('h:')) return /^@[^\s@]+$/u.test(key.slice(2));
	if (key.startsWith('i:')) return isChannelId(key.slice(2)) && key.slice(2) === key.slice(2).trim();
	if (key.startsWith('r:')) { const slash = key.lastIndexOf('/'); return slash > 2 && !!validateRegexSpec(key.slice(2, slash), key.slice(slash + 1)); }
	return false;
};

export function isValidStoredRule(rule: any): boolean {
	if (!isObject(rule) || typeof rule.value !== 'string') return false;
	if (rule.type === 'handle') return !!sanitizeHandle(rule.value) && /^@[^\s@]+$/u.test(rule.value.trim());
	if (rule.type === 'id') return isChannelId(rule.value);
	if (rule.type === 'regex') return (rule.flags === undefined || typeof rule.flags === 'string') && !!validateRegexSpec(rule.value, rule.flags || '');
	return false;
}

export function isValidV2Snapshot(raw: any): boolean {
	if (!isObject(raw) || raw.version !== 2 || !Array.isArray(raw.items) || !raw.items.every(isValidStoredRule)) return false;
	if (raw.updatedAt !== undefined && !isClock(raw.updatedAt)) return false;
	if (raw.sync === undefined) return true;
	if (!isObject(raw.sync)) return false;
	if (raw.sync.clock !== undefined && !isClock(raw.sync.clock)) return false;
	if (raw.sync.clear != null && !isRevision(raw.sync.clear)) return false;
	if (raw.sync.entries === undefined) return true;
	if (!isObject(raw.sync.entries)) return false;
	const entries = raw.sync.entries as Record<string, any>;
	if (!Object.entries(entries).every(([key, entry]: [string, any]) => {
		if (!isValidStoredKey(key) || !isObject(entry) || (entry.revision !== undefined && !isRevision(entry.revision)) || (entry.deleted !== undefined && typeof entry.deleted !== 'boolean')) return false;
		if (entry.item === undefined) return entry.deleted === true;
		if (!isValidStoredRule(entry.item)) return false;
		const itemKey = getItemKey(entry.item);
		return key.startsWith('h:') && itemKey?.startsWith('h:') ? key.toLowerCase() === itemKey.toLowerCase() : key === itemKey;
	})) return false;
	const normalizedKeys = new Set(Object.entries(entries).map(([key, entry]) => entry.item ? getItemKey(entry.item) || key : key));
	const ambiguousDeletedHandles = new Set(Object.entries(entries).filter(([key, entry]) => key.startsWith('h:') && entry.deleted === true).map(([key]) => key.toLowerCase()));
	return raw.items.every((item: any) => {
		const key = getItemKey(item);
		return !key || !key.startsWith('h:') || normalizedKeys.has(key) || !ambiguousDeletedHandles.has(key.toLowerCase());
	});
}

export function isValidV1Snapshot(raw: any): boolean {
	return isObject(raw) && raw.version === 1 && Array.isArray(raw.handles)
		&& raw.handles.every((handle: any) => isValidStoredRule({ type: 'handle', value: handle }));
}

export function isValidLegacyHandles(raw: any): boolean {
	const handles = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,\n]/).map(handle => handle.trim()).filter(Boolean) : null;
	return !!handles && handles.every((handle: any) => isValidStoredRule({ type: 'handle', value: handle }));
}
