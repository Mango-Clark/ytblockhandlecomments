import { exportRegexLiteral, isChannelId, parseRegexLiteral, type BlockItem } from './02-utils-i18n.ts';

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
	const flags = 'flags' in value && typeof value.flags === 'string' ? value.flags : '';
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

export function parseManagerImport(text: string): BlockItem[] {
	const rawText = String(text || '').trim();
	if (!rawText) return [];
	try {
		const value = JSON.parse(rawText);
		if (value && Array.isArray(value.items)) return value.items;
		if (value && Array.isArray(value.handles)) return value.handles.map((handle: any) => ({ type: 'handle', value: handle }));
		const regex = readTextRegex(value);
		return regex ? [regex] : [];
	} catch { }
	return rawText.split(/\n+/).flatMap<BlockItem>(line => {
		const trimmed = line.trim();
		if (trimmed.startsWith('{')) {
			try {
				const regex = readTextRegex(JSON.parse(trimmed));
				if (regex) return [regex];
			} catch { }
		}
		const literal = readRegexLiteral(trimmed);
		if (literal) return [literal];
		return trimmed.split(',').map(value => value.trim()).filter(Boolean).map(value => readRegexLiteral(value) ?? ({
			type: isChannelId(value) ? 'id' : 'handle',
			value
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
