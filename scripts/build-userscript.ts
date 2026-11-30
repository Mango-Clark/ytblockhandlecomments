import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { LOCALES } from '../src/i18n/locales.ts';

const __dirname = path.dirname(path.resolve(process.argv[1] || 'scripts/build-userscript.ts'));
export const root = path.resolve(__dirname, '..');
const outputPath = path.join(root, 'ytblockhandlecomments.js');
const outputLockPath = path.join(root, '.ytblock-output-lock');
export const releaseLockPath = path.join(root, '.ytblock-release-lock');
export const releaseHookLockEnv = 'YTCB_RELEASE_HOOK_LOCK_PATH';
const headerPath = path.join(root, 'src', '00-userscript-header.ts');
const entryPoint = path.join(root, 'src', '14-bootstrap.ts');
const versionPath = path.join(root, 'VERSION');
const templateSourcePath = path.join(root, 'src', 'template');
const generatedDocumentNotice = '<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->\n';
const generatedTodoNotice = '<!-- Generated from src/template/docs/TODO.md. For TODO-only updates, edit both TODO files directly and skip builds and commits. See docs/AGENTS.md. -->\n';

export const documentOutputs = [
	...LOCALES.map(locale => locale.readme),
	'docs/ABOUT.md',
	'docs/CHANGELOG.md',
	'docs/ko-kr/CHANGELOG.md',
	'docs/WIKI.md',
	'docs/ko-kr/WIKI.md',
	...LOCALES.filter(locale => locale.code !== 'en-us' && locale.code !== 'ko-kr').map(locale => `docs/${locale.code}/CONTRIBUTING.md`),
	'docs/README.md',
	'docs/TODO.md',
];

type GeneratedFile = { path: string; content: string };
export type GeneratedFileOps = {
	writeFileSync: (file: string, content: string, encoding: 'utf8') => void;
	readFileSync: (file: string, encoding: 'utf8') => string;
	renameSync: (from: string, to: string) => void;
	rmSync: (file: string, options: { force: boolean }) => void;
	existsSync: (file: string) => boolean;
};

const defaultGeneratedFileOps: GeneratedFileOps = {
	writeFileSync: (file, content, encoding) => fs.writeFileSync(file, content, encoding),
	readFileSync: (file, encoding) => fs.readFileSync(file, encoding),
	renameSync: (from, to) => fs.renameSync(from, to),
	rmSync: (file, options) => fs.rmSync(file, options),
	existsSync: file => fs.existsSync(file)
};

const normalizeNewlines = (value: unknown): string => String(value || '').replace(/\r\n/g, '\n');
const readRawSource = (file: string): string => normalizeNewlines(fs.readFileSync(file, 'utf8')).trimEnd();
export const parseVersion = (source: string, allowDevelopment = false): string => {
	const version = source.trim();
	const base = allowDevelopment ? version.replace(/\+$/, '') : version;
	if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(base)) throw new Error(`Invalid VERSION: ${version}`);
	return version;
};

export const readVersion = (versionFile = versionPath): string => parseVersion(fs.readFileSync(versionFile, 'utf8'), true);

export const replaceVersionTokens = (source: string, version: string): string => {
	const generated = source.replaceAll('{{version}}', version);
	if (generated.includes('{{version}}')) throw new Error('Unreplaced {{version}} token.');
	return generated;
};

const templatePathFor = (output: string): string => path.join(templateSourcePath, output);
const listTemplateOutputs = (directory = templateSourcePath, prefix = ''): string[] => fs.readdirSync(directory, { withFileTypes: true })
	.flatMap(entry => entry.isDirectory()
		? listTemplateOutputs(path.join(directory, entry.name), path.join(prefix, entry.name))
		: entry.name.endsWith('.md') ? [path.join(prefix, entry.name).replace(/\\/g, '/')] : []);
const ensureDocumentTemplates = (): void => {
	const actual = listTemplateOutputs().sort();
	const expected = [...documentOutputs].sort();
	if (actual.join('\n') !== expected.join('\n')) throw new Error(`Unknown or missing document template in src/template/: ${actual.join(', ')}`);
};

const transactionId = (): string => `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;

type TransactionFile = GeneratedFile & {
	temporaryPath: string;
	backupPath: string;
	hadOriginal: boolean;
	originalMoved: boolean;
	targetPublished: boolean;
};


const cleanupTransactionFiles = (files: TransactionFile[], ops: GeneratedFileOps, removeBackups = true): unknown[] => {
	const errors: unknown[] = [];
	for (const file of files) {
		try {
			if (ops.existsSync(file.temporaryPath)) ops.rmSync(file.temporaryPath, { force: true });
		} catch (error) { errors.push(error); }
	}
	if (!removeBackups || errors.length) return errors;
	for (const file of files) {
		try {
			if (ops.existsSync(file.backupPath)) ops.rmSync(file.backupPath, { force: true });
		} catch (error) { errors.push(error); }
	}
	return errors;
};

const rollbackGeneratedFiles = (files: TransactionFile[], ops: GeneratedFileOps): unknown[] => {
	const errors: unknown[] = [];
	for (const file of [...files].reverse()) {
		if (file.originalMoved) {
			let targetReady = true;
			try {
				if (ops.existsSync(file.path)) ops.rmSync(file.path, { force: true });
			} catch (error) {
				errors.push(error);
				targetReady = false;
			}
			if (targetReady) {
				try {
					if (ops.existsSync(file.backupPath)) ops.renameSync(file.backupPath, file.path);
				} catch (error) { errors.push(error); }
			}
		} else if (file.targetPublished) {
			try {
				if (ops.existsSync(file.path)) ops.rmSync(file.path, { force: true });
			} catch (error) { errors.push(error); }
		}
	}
	return errors;
};

export const publishGeneratedFiles = (
	generatedFiles: GeneratedFile[],
	ops: GeneratedFileOps = defaultGeneratedFileOps,
	id = transactionId()
): void => {
	const paths = generatedFiles.map(file => file.path);
	if (new Set(paths).size !== paths.length) throw new Error('Generated output paths must be unique.');
	const files: TransactionFile[] = generatedFiles.map(file => ({
		...file,
		temporaryPath: `${file.path}.tmp-${id}`,
		backupPath: `${file.path}.bak-${id}`,
		hadOriginal: ops.existsSync(file.path),
		originalMoved: false,
		targetPublished: false
	}));
	try {
		for (const file of files) ops.writeFileSync(file.temporaryPath, file.content, 'utf8');
		for (const file of files) {
			if (ops.readFileSync(file.temporaryPath, 'utf8') !== file.content) throw new Error(`Staged output validation failed: ${file.path}`);
		}
		for (const file of files) {
			if (file.hadOriginal) {
				ops.renameSync(file.path, file.backupPath);
				file.originalMoved = true;
			}
			ops.renameSync(file.temporaryPath, file.path);
			file.targetPublished = true;
		}
	} catch (error) {
		const rollbackErrors = rollbackGeneratedFiles(files, ops);
		const cleanupErrors = cleanupTransactionFiles(files, ops, rollbackErrors.length === 0);
		const recoveryErrors = [...rollbackErrors, ...cleanupErrors];
		if (recoveryErrors.length) throw new AggregateError(recoveryErrors, 'Generated output transaction failed and recovery was incomplete.', { cause: error });
		throw error;
	}
	const cleanupErrors = cleanupTransactionFiles(files, ops);
	if (cleanupErrors.length) throw new AggregateError(cleanupErrors, 'Generated output transaction published but cleanup was incomplete.');
};
const readDocumentTemplates = (version: string, sources: ReadonlyMap<string, string>): GeneratedFile[] => {
	ensureDocumentTemplates();
	return documentOutputs.map(output => {
		const template = templatePathFor(output);
		const source = sources.get(template)?.trimEnd() ?? readRawSource(template);
		let content = replaceVersionTokens(source, version);
		if (LOCALES.some(locale => locale.readme === output)) {
			for (const token of ['{{language_links}}', '{{translation_contributors}}']) {
				if (!content.includes(token)) throw new Error(`Missing ${token} in src/template/${output}`);
			}
			const links = LOCALES.map(locale => `[${locale.name}](${path.posix.relative(path.posix.dirname(output), locale.readme)})`);
			const contributors = LOCALES.filter(locale => locale.contributors.length)
				.map(locale => `- ${locale.name} - ${locale.contributors.join(', ')}`);
			content = content.replaceAll('{{language_links}}', links.join(' | '))
				.replaceAll('{{translation_contributors}}', contributors.join('\n'));
		}
		const notice = output === 'docs/TODO.md' ? generatedTodoNotice : generatedDocumentNotice;
		return { path: path.join(root, output), content: `${notice}${content}\n` };
	});
};

export const buildGeneratedFiles = async (version = readVersion(), sources: ReadonlyMap<string, string> = new Map()): Promise<GeneratedFile[]> => {
	const development = parseVersion(version, true).endsWith('+');
	const header = replaceVersionTokens(readRawSource(headerPath), version)
		.replaceAll('{{dev_name_suffix}}', development ? ' (Dev)' : '')
		.replaceAll('{{dev_namespace_suffix}}', development ? '_Dev' : '')
		.replaceAll('{{update_branch}}', development ? 'dev' : 'master');
	const result = await esbuild.build({
		bundle: true, entryPoints: [entryPoint], format: 'iife', globalName: 'YTBlockHandleComments', legalComments: 'none',
		minify: true, platform: 'browser', target: 'es2022', treeShaking: true, write: false
	});
	const body = replaceVersionTokens(result.outputFiles[0].text.trimEnd(), version);
	return [{ path: outputPath, content: `${header}\n${body}\n` }, ...readDocumentTemplates(version, sources)];
};

export const findOutdatedGeneratedFiles = (generatedFiles: GeneratedFile[], ops: GeneratedFileOps = defaultGeneratedFileOps): GeneratedFile[] => generatedFiles
	.filter(file => !ops.existsSync(file.path) || normalizeNewlines(ops.readFileSync(file.path, 'utf8')) !== file.content);

export const withGeneratedOutputLock = async (run: () => void | Promise<void>, lockPath = outputLockPath): Promise<void> => {
	try {
		fs.mkdirSync(lockPath);
	} catch (error) {
		if ((error as { code?: string }).code !== 'EEXIST') throw error;
		throw new Error(`Another process holds the lock: ${lockPath}`, { cause: error });
	}
	try { await run(); }
	finally { fs.rmdirSync(lockPath); }
};

export const assertReleaseAllowsBuild = (lockPath = releaseLockPath, hookPath = process.env[releaseHookLockEnv]): void => {
	if (fs.existsSync(lockPath) && hookPath !== lockPath) {
		throw new Error('A release holds the lock: ' + lockPath);
	}
};

const main = async (): Promise<void> => {
	if (process.argv.includes('--check')) {
		const outdated = findOutdatedGeneratedFiles(await buildGeneratedFiles());
		if (outdated.length) {
			console.error(`Generated files are out of sync: ${outdated.map(file => path.relative(root, file.path)).join(', ')}. Run npm run build.`);
			process.exit(1);
		}
		return;
	}
	assertReleaseAllowsBuild();
	await withGeneratedOutputLock(async () => {
		assertReleaseAllowsBuild();
		publishGeneratedFiles(await buildGeneratedFiles());
	});
};

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve('scripts/build-userscript.ts')) {
	main().catch(error => { console.error(error); process.exit(1); });
}
