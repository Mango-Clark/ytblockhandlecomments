import { isValidStoredRule } from './04a-storage-validation.ts';
import { exportRegexLiteral, getHandleCompareKey, isChannelId, parseRegexLiteral, sanitizeHandle, validateRegexSpec, type BlockItem, type PairRecord } from './02-utils-i18n.ts';

function formatTextRule(item: BlockItem): string {
	if (item.type !== 'regex') return item.value;
	if (!/[\n\r\u2028\u2029]/.test(item.value)) return exportRegexLiteral(item);
	return JSON.stringify(item).replace(/[\u2028\u2029]/g, char => char === '\u2028' ? '\\u2028' : '\\u2029');
}

function readRegexLiteral(text: string): BlockItem | null {
	const literal = parseRegexLiteral(text);
	return literal ? { type: 'regex', value: literal.pattern, flags: literal.flags } : null;
}

function readTextRegex(value: unknown): BlockItem | null {
	if (!value || typeof value !== 'object' || !('type' in value) || value.type !== 'regex') return null;
	if (!('value' in value) || typeof value.value !== 'string') return null;
	if ('flags' in value && typeof value.flags !== 'string') return null;
	const flags = 'flags' in value ? value.flags as string : '';
	return { type: 'regex', value: value.value, flags };
}

export type BackupPair = { handle: string; ucid: string; handleBlocked?: boolean; idBlocked?: boolean; ruleHandle?: string };

export function createManagerExport(items: BlockItem[], pairs: BackupPair[] = []): { json: string; text: string } {
	const handles = new Set(items.filter(item => item.type === 'handle').map(item => item.value));
	const ids = new Set(items.filter(item => item.type === 'id').map(item => item.value));
	const paired = pairs.filter(pair => isChannelId(pair.ucid) && (handles.has(pair.ruleHandle || pair.handle) || ids.has(pair.ucid))).map(({ handle, ucid, ruleHandle }) => ({ handle, ucid, ...(ruleHandle && ruleHandle !== handle ? { ruleHandle } : {}), ...(handles.has(ruleHandle || handle) ? {} : { handleBlocked: false }), ...(ids.has(ucid) ? {} : { idBlocked: false }) }));
	const pairedHandles = new Set(paired.map(pair => pair.ruleHandle || pair.handle));
	const pairedIds = new Set(paired.map(pair => pair.ucid));
	const standalone = items.filter(item => item.type === 'handle' ? !pairedHandles.has(item.value) : item.type !== 'id' || !pairedIds.has(item.value));
	return {
		json: JSON.stringify({ version: 3, exportedAt: Date.now(), items: standalone, pairs: paired }, null, 2),
		text: [...standalone.map(formatTextRule), ...paired.map(pair => JSON.stringify({ type: 'pair', ...pair }))].join('\n')
	};
}

export function downloadManagerExport(filename: string, content: string, type: string): void {
	const blob = new Blob([content], { type: `${type};charset=utf-8` });
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 0);
}

function validateImportedItems(items: unknown[]): BlockItem[] {
	return items.map(item => {
		if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid import');
		const rule = item as Record<string, unknown>;
		if (typeof rule.value !== 'string') throw new Error('Invalid import');
		if (rule.type === 'handle' && sanitizeHandle(rule.value) && /^@[^\s@]+$/u.test(rule.value.trim())) return { type: 'handle', value: rule.value };
		if (rule.type === 'id' && isChannelId(rule.value)) return { type: 'id', value: rule.value };
		if (rule.type === 'regex' && (rule.flags === undefined || typeof rule.flags === 'string')) {
			const spec = validateRegexSpec(rule.value, rule.flags as string | undefined);
			if (spec) return { type: 'regex', value: spec.pattern, flags: spec.flags };
		}
		throw new Error('Invalid import');
	});
}

export function parseManagerImport(text: string): BlockItem[] {
	const rawText = String(text || '').trim();
	if (!rawText) return [];
	let value: any;
	let parsed = false;
	try { value = JSON.parse(rawText); parsed = true; } catch { }
	if (parsed) {
		if (value && !Array.isArray(value) && typeof value === 'object') {
			if ((value.version === 2 || value.version === undefined) && Array.isArray(value.items)) return validateImportedItems(value.items);
			if ((value.version === 1 || value.version === undefined) && Array.isArray(value.handles)) return validateImportedItems(value.handles.map((handle: unknown) => ({ type: 'handle', value: handle })));
			const regex = value.version === undefined ? readTextRegex(value) : null;
			if (regex) return validateImportedItems([regex]);
		}
		throw new Error('Invalid import');
	}
	return rawText.split(/\n+/).flatMap<BlockItem>(line => {
		const trimmed = line.trim();
		if (trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('"')) {
			let regex: BlockItem | null = null;
			try { regex = readTextRegex(JSON.parse(trimmed)); } catch { }
			if (!regex) throw new Error('Invalid import');
			return validateImportedItems([regex]);
		}
		const literal = readRegexLiteral(trimmed);
		if (literal) return [literal];
		return trimmed.split(',').map(value => value.trim()).filter(Boolean).map(value => readRegexLiteral(value) ?? ({
			type: isChannelId(value) ? 'id' : 'handle', value
		}));
	}).filter(isValidStoredRule);
}

export function parseManagerBackup(text: string): { items: BlockItem[]; pairs: BackupPair[] } {
	const raw = String(text || '').trim();
	const validatePairs = (values: unknown[]): BackupPair[] => values.map(value => {
		if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid pair');
		const pair = value as Record<string, unknown>;
		if (typeof pair.handle !== 'string' || !/^@[^\s@]+$/u.test(pair.handle) || typeof pair.ucid !== 'string' || !isChannelId(pair.ucid) || pair.ucid !== pair.ucid.trim()) throw new Error('Invalid pair');
		if (pair.ruleHandle !== undefined && (typeof pair.ruleHandle !== 'string' || !/^@[^\s@]+$/u.test(pair.ruleHandle) || pair.ruleHandle.toLocaleLowerCase() !== pair.handle.toLocaleLowerCase())) throw new Error('Invalid pair');
		if ((pair.handleBlocked !== undefined && typeof pair.handleBlocked !== 'boolean') || (pair.idBlocked !== undefined && typeof pair.idBlocked !== 'boolean') || (pair.handleBlocked === false && pair.idBlocked === false)) throw new Error('Invalid pair');
		return { handle: pair.handle, ucid: pair.ucid, ...(pair.ruleHandle && pair.ruleHandle !== pair.handle ? { ruleHandle: pair.ruleHandle as string } : {}), ...(pair.handleBlocked === false ? { handleBlocked: false } : {}), ...(pair.idBlocked === false ? { idBlocked: false } : {}) };
	});
	let parsed: any;
	try { parsed = JSON.parse(raw); } catch { }
	if (parsed?.version === 3) {
		if (!Array.isArray(parsed.items) || !Array.isArray(parsed.pairs)) throw new Error('Invalid backup');
		return { items: validateImportedItems(parsed.items), pairs: validatePairs(parsed.pairs) };
	}
	const lines = raw.split(/\n+/);
	const pairs: BackupPair[] = [];
	const rest: string[] = [];
	for (const line of lines) {
		let value: any;
		try { value = JSON.parse(line); } catch { }
		if (value?.type === 'pair') pairs.push(...validatePairs([value]));
		else rest.push(line);
	}
	return { items: parseManagerImport(rest.join('\n')), pairs };
}

export function persistManagerImport(storage: any, importedItems: BlockItem[]) {
	const before = storage.all().length;
	const nextItems = [...(storage.allStoredRules?.() || storage.all()), ...importedItems];
	const persistence = storage.setAllPreservingVariantsResult
		? storage.setAllPreservingVariantsResult(nextItems)
		: storage.setAllResult
		? storage.setAllResult(nextItems)
		: (() => {
			const value = storage.setAll(nextItems);
			return { ok: !storage.getLastSaveError?.(), value };
		})();
	return { ok: !!persistence.ok, count: persistence.ok ? persistence.value.length - before : 0 };
}

function attachStoredRuleAliases(pairs: BackupPair[], blockedHandles: Set<string>): void {
	const exactPairs = new Set(pairs.map(pair => pair.handle));
	const orphanPairs = new Map<string, BackupPair | null>();
	for (const pair of pairs) {
		const key = getHandleCompareKey(pair.handle);
		if (key && !blockedHandles.has(pair.handle)) orphanPairs.set(key, orphanPairs.has(key) ? null : pair);
	}
	const orphanRules = new Map<string, string | null>();
	for (const handle of blockedHandles) {
		const key = getHandleCompareKey(handle);
		if (key && !exactPairs.has(handle)) orphanRules.set(key, orphanRules.has(key) ? null : handle);
	}
	for (const [key, pair] of orphanPairs) {
		const handle = orphanRules.get(key);
		if (pair && handle) pair.ruleHandle = handle;
	}
}

export async function persistManagerBackup(app: any, backup: { items: BlockItem[]; pairs: BackupPair[] }, isActive = () => true, signal: AbortSignal | null = null) {
	const { storage, pairStore, pairService, settings } = app;
	if (!storage.refreshFromStorage() || !pairStore.refreshFromStorage()) throw new Error('Unable to refresh storage');
	const snapshot = () => JSON.stringify([storage._entries, storage._clearRevision, pairStore._pairEntries, pairStore._clearRevision]);
	const before = snapshot();
	const previous: BlockItem[] = storage.allStoredRules();
	const blockedHandles = new Set(previous.filter(item => item.type === 'handle').map(item => item.value));
	const existing: PairRecord[] = pairStore.allStoredPairs();
	const existingPairs: BackupPair[] = existing.map(({ handle, ucid }: BackupPair) => ({ handle, ucid }));
	const caseSensitive = settings.isHandleCaseSensitive();
	if (!caseSensitive) attachStoredRuleAliases(existingPairs, blockedHandles);
	const all: BackupPair[] = [...existingPairs, ...backup.pairs];
	const byHandle = new Map<string, BackupPair[]>();
	for (const pair of all) {
		if (!byHandle.has(pair.handle)) byHandle.set(pair.handle, []);
		byHandle.get(pair.handle)!.push(pair);
	}
	const importedSpellings = new Set(backup.pairs.map(pair => pair.handle));
	const affected = new Set<BackupPair>();
	for (const [handle, pairs] of byHandle) {
		if (importedSpellings.has(handle) && new Set(pairs.map(pair => pair.ucid)).size > 1) {
			for (const pair of pairs) affected.add(pair);
		}
	}

	const resolved = new Map<string, PairRecord>();
	for (const id of new Set(Array.from(affected, (item: BackupPair) => item.ucid).filter(Boolean))) {
		if (!isActive() || signal?.aborted) throw new Error('Import cancelled');
		const result = await pairService.resolveUcidToHandle(id, { force: true, signal });
		if (!isActive() || signal?.aborted) throw new Error('Import cancelled');
		const handle = sanitizeHandle(result.handle);
		if (result.ucid !== id || !handle) throw new Error('Unable to verify pair');
		resolved.set(id, { handle, ucid: id, verifiedAt: Date.now(), status: 'verified', source: result.source, lastResolvedUcid: id, lastError: null });
	}
	const resolvedByHandle = new Map(Array.from(resolved.values(), (item: PairRecord) => [item.handle, item.ucid] as const));
	const conflictsWithResolved = (handle: string, ucid: string) => resolvedByHandle.has(handle) && resolvedByHandle.get(handle) !== ucid;
	if (resolvedByHandle.size !== resolved.size || all.some(pair => !affected.has(pair)
		&& (conflictsWithResolved(pair.handle, pair.ucid) || (pair.ruleHandle && pair.handleBlocked !== false && conflictsWithResolved(pair.ruleHandle, pair.ucid))))) throw new Error('Conflicting verified handles');
	const unaffectedRules = new Map(existingPairs.filter(pair => !affected.has(pair) && blockedHandles.has(pair.ruleHandle || pair.handle))
		.map(pair => [pair.ruleHandle || pair.handle, pair.ucid]));
	const ownsOtherRule = (handle: string, ucid: string) => unaffectedRules.has(handle) && unaffectedRules.get(handle) !== ucid;
	if (backup.pairs.some(pair => !affected.has(pair)
		&& (ownsOtherRule(pair.handle, pair.ucid) || (pair.ruleHandle && pair.handleBlocked !== false && ownsOtherRule(pair.ruleHandle, pair.ucid))))) throw new Error('Conflicting verified handles');
	if (!isActive() || !storage.refreshFromStorage() || !pairStore.refreshFromStorage() || snapshot() !== before
		|| settings.isHandleCaseSensitive() !== caseSensitive) throw new Error('Storage changed during import');
	const beforeCount = storage.all().length;
	const replacedPairs = existingPairs.filter(pair => affected.has(pair) && blockedHandles.has(pair.ruleHandle || pair.handle));
	const removeHandles = new Set(replacedPairs.map(pair => pair.ruleHandle || pair.handle));
	const exactExisting = new Map(existing.map(item => [JSON.stringify([item.handle, item.ucid]), item]));
	const records = backup.pairs.filter(pair => !affected.has(pair)).map(pair => exactExisting.get(JSON.stringify([pair.handle, pair.ucid])) || { ...pair, verifiedAt: null, status: 'unverified', source: 'import', lastResolvedUcid: null, lastError: null }).concat(Array.from(resolved.values()));
	const importedHandles = new Set(backup.pairs.filter(pair => pair.handleBlocked !== false).map(pair => affected.has(pair) ? resolved.get(pair.ucid)?.handle : pair.ruleHandle || pair.handle).filter(Boolean));
	const activeResolvedHandles = new Set(replacedPairs.map(pair => resolved.get(pair.ucid)?.handle).filter(Boolean));
	const next = [...previous.filter((item: BlockItem) => item.type !== 'handle' || !removeHandles.has(item.value)), ...backup.items,
		...Array.from(new Set([...importedHandles, ...activeResolvedHandles]), (value: string) => ({ type: 'handle' as const, value })),
		...backup.pairs.filter(pair => pair.idBlocked !== false).map(pair => ({ type: 'id' as const, value: pair.ucid }))];
	const saved = storage.saveWithPairs(next, 'import', () => pairStore.replacePairs(Array.from(affected, (item: BackupPair) => item.handle), records), true);
	if (!saved.ok) {
		app.refreshAfterStorageChange();
		throw saved.error || new Error('Unable to synchronize imported rules and pairs');
	}
	return { ok: true, count: Math.max(0, storage.all().length - beforeCount) };
}
