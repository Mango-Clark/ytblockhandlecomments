import { exportRegexLiteral, isChannelId, parseRegexLiteral, sanitizeHandle, validateRegexSpec, type BlockItem } from './02-utils-i18n.ts';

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

export function createManagerExport(items: BlockItem[]): { json: string; text: string } {
	return {
		json: JSON.stringify({ version: 2, exportedAt: Date.now(), items }, null, 2),
		text: items.map(formatTextRule).join('\n')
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
	});
}

export function persistManagerImport(storage: any, importedItems: BlockItem[]) {
	const before = storage.all().length;
	const nextItems = [...storage.all(), ...importedItems];
	const persistence = storage.setAllResult
		? storage.setAllResult(nextItems)
		: (() => {
			const value = storage.setAll(nextItems);
			return { ok: !storage.getLastSaveError?.(), value };
		})();
	return { ok: !!persistence.ok, count: persistence.ok ? persistence.value.length - before : 0 };
}
