import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { buildGeneratedFiles, documentOutputs, findOutdatedGeneratedFiles, parseVersion, publishGeneratedFiles, readVersion, releaseHookLockEnv, releaseLockPath, withGeneratedOutputLock } from './build-userscript.ts';
import { LOCALES } from '../src/i18n/locales.ts';

const __dirname = path.dirname(path.resolve(process.argv[1] || 'scripts/bump-version.ts'));
const root = path.resolve(__dirname, '..');
const today = formatReleaseDate(new Date());

export function formatReleaseDate(date: Date): string {
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return [date.getFullYear(), month, day].join('-');
}

const releaseFlags = ['--check', '--force-version', '--ff-master', '--push-master', '--resume-dev'];
const usage = 'Usage: npm run bump:version -- <MAJOR.MINOR.PATCH> [--check] [--force-version] [--ff-master] [--push-master] [--resume-dev] [--base <SHA>]';

export const parseReleaseArgs = (args: string[]) => {
	const flags = new Set<string>();
	let version = '';
	let hasSeparator = false;
	let base: string | undefined;
	for (let index = 0; index < args.length; index += 1) {
		const arg = args[index];
		if (arg === '--base' && !base && /^[0-9a-f]{40}$/.test(args[index + 1] || '')) {
			base = args[++index];
			continue;
		}
		if (arg === '--' && version && !hasSeparator) {
			hasSeparator = true;
		} else if (releaseFlags.includes(arg) && !flags.has(arg)) {
			flags.add(arg);
		} else if (!version && !arg.startsWith('-')) {
			version = parseVersion(arg);
		} else {
			throw new Error(`Unexpected release argument: ${arg}\n${usage}`);
		}
	}
	if (!version) throw new Error(usage);
	const check = flags.has('--check');
	const resumeDevelopment = flags.has('--resume-dev');
	if (base && (check || resumeDevelopment)) throw new Error('--base cannot be combined with --check or --resume-dev.');
	if (check && resumeDevelopment) throw new Error('--resume-dev cannot be combined with --check.');
	return {
		version,
		...(base ? { base } : {}),
		check,
		resumeDevelopment,
		forceVersion: flags.has('--force-version'),
		fastForwardMaster: flags.has('--ff-master') || flags.has('--push-master'),
		pushMaster: flags.has('--push-master')
	};
};

export const compareVersions = (left: string, right: string): number => {
	const leftParts = left.replace(/\+$/, '').split('.').map(BigInt);
	const rightParts = right.replace(/\+$/, '').split('.').map(BigInt);
	for (let index = 0; index < leftParts.length; index += 1) {
		if (leftParts[index] < rightParts[index]) return -1;
		if (leftParts[index] > rightParts[index]) return 1;
	}
	return 0;
};

export const assertVersionNotDowngraded = (target: string, current: string, force = false): void => {
	if (!force && compareVersions(target, current) < 0) {
		throw new Error(`Version downgrade blocked: ${target} is lower than ${current}. Use --force-version to override.`);
	}
};

type VersionFile = {
	path: string;
	writeOnly?: boolean;
	replace: (text: string) => string;
};

const CHANGELOG_SECTIONS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];
export const releaseFiles = [
	'VERSION',
	'src/00-userscript-header.ts',
	'src/02-utils-i18n.ts',
	...documentOutputs.map(file => `src/template/${file}`),
	...documentOutputs,
	'ytblockhandlecomments.js'
];

export const releasePushCommand = (tag: string, pushMaster: boolean): string[] => [
	'push', '--atomic', 'origin', 'refs/heads/dev', `refs/tags/${tag}`,
	...(pushMaster ? ['refs/heads/master'] : [])
];

export const buildFreshUnreleased = (file: string): string => {
	const directory = path.posix.dirname('/' + file.replaceAll('\\', '/'));
	const locale = LOCALES.find(({ code }) => directory.endsWith(`/docs/${code}`))?.code || 'en-us';
	const emptyEntry = ({
		'en-us': 'None', 'ko-kr': '없음', 'ja-jp': '変更なし', 'de-de': 'Keine', 'zh-cn': '无',
		'zh-tw': '無', 'fr-fr': 'Aucune', 'pt-br': 'Nenhuma', 'ru-ru': 'Нет', 'id-id': 'Tidak ada'
	} as const)[locale];
	const sections = CHANGELOG_SECTIONS
		.map(section => `### ${section}\n\n- ${emptyEntry}`)
		.join('\n\n');
	return `## [Unreleased]\n\n${sections}`;
};

export const removeCompletedTodoItems = (text: string): string => {
	const lines = text.split(/\r?\n/);
	const kept: string[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		if (!/^\s*-\s*\[x\]\s+/i.test(lines[index])) {
			kept.push(lines[index]);
			continue;
		}
		index += 1;
		while (index < lines.length && (/^\s*$/.test(lines[index]) || /^\s+/.test(lines[index]))) index += 1;
		index -= 1;
	}
	return kept.join('\n');
};

const isEmptyChangelogLine = (line: string): boolean => /^\s*-\s+(?:None|없음)\s*$/.test(line);

const cleanReleaseBody = (body: string): string => CHANGELOG_SECTIONS.reduce((current, section) => {
	const pattern = new RegExp(`(### ${section}\\n\\n)([\\s\\S]*?)(?=\\n\\n### |$)`, 'g');
	return current.replace(pattern, (match: string, heading: string, sectionBody: string) => {
		const lines = sectionBody.split('\n');
		const hasRealEntry = lines.some(line => /^\s*-\s+/.test(line) && !isEmptyChangelogLine(line));
		if (!hasRealEntry) return match;
		return heading + lines.filter(line => !isEmptyChangelogLine(line)).join('\n').trimEnd();
	});
}, body);

export const releaseChangelog = (text: string, file: string, releaseVersion: string, releaseDate = today): string => {
	const version = releaseVersion;
	if (text.includes(`## [${version}] - `)) return text;
	const match = /^## \[Unreleased\]\n([\s\S]*?)(?=\n## \[)/m.exec(text);
	if (!match) throw new Error(`Missing Unreleased section: ${file}`);
	const unreleasedBody = cleanReleaseBody(match[1].trimEnd());
	const freshUnreleased = buildFreshUnreleased(file);
	const releaseSection = `## [${version}] - ${releaseDate}\n${unreleasedBody}\n`;
	return text.slice(0, match.index) + freshUnreleased + '\n\n' + releaseSection + text.slice(match.index + match[0].length);
};

const versionFiles = (version: string, check: boolean): VersionFile[] => [
	{
		path: 'VERSION',
		replace: text => check && text.trim() === `${version}+` ? text : `${version}\n`
	},
	...documentOutputs.filter(file => file.endsWith('/CHANGELOG.md')).map(file => {
		const path = `src/template/${file}`;
		return { path, replace: (text: string) => releaseChangelog(text, path, version) };
	}),
	{
		path: 'src/template/docs/TODO.md',
		writeOnly: true,
		replace: removeCompletedTodoItems
	}
];

const runGit = (args: string[], stdio: 'inherit' | 'pipe' = 'inherit') => execFileSync('git', args, {
	cwd: root,
	env: { ...process.env, [releaseHookLockEnv]: releaseLockPath },
	stdio,
	encoding: 'utf8'
});

export const getMasterFastForwardInstructions = () => [
	'Cannot fast-forward master because it is not an ancestor of dev.',
	'Inspect the branch history with git log --left-right --oneline master...dev.',
	'Resolve the branch divergence before running the release again.'
].join('\n');

const printMasterFastForwardInstructions = () => console.error(getMasterFastForwardInstructions());

const ensureReleaseBranch = () => {
	const branch = runGit(['branch', '--show-current'], 'pipe').trim();
	if (branch !== 'dev') runGit(['switch', 'dev']);
};

export const findOtherMasterWorktree = (worktrees: string, currentPath: string): string | null => {
	for (const record of worktrees.split('\0\0')) {
		const [worktree, ...details] = record.split('\0');
		if (worktree !== 'worktree ' + currentPath && details.includes('branch refs/heads/master')) {
			return worktree.slice('worktree '.length);
		}
	}
	return null;
};

const ensureMasterCanFastForward = () => {
	const currentPath = runGit(['rev-parse', '--show-toplevel'], 'pipe').replace(/\r?\n$/, '');
	const masterWorktree = findOtherMasterWorktree(runGit(['worktree', 'list', '--porcelain', '-z'], 'pipe'), currentPath);
	if (masterWorktree) throw new Error('Aborted before release because master is checked out at ' + masterWorktree);
	try {
		runGit(['merge-base', '--is-ancestor', 'refs/heads/master', 'refs/heads/dev'], 'pipe');
	} catch {
		printMasterFastForwardInstructions();
		throw new Error('Aborted before release because master cannot fast-forward to dev.');
	}
};

const fastForwardMaster = (versionTag: string) => {
	try {
		const releaseCommit = runGit(['rev-parse', `refs/tags/${versionTag}^{commit}`], 'pipe').trim();
		runGit(['fetch', '--no-tags', '--no-write-fetch-head', '--no-recurse-submodules', '.', `${releaseCommit}:refs/heads/master`]);
	} catch (error) {
		throw new Error(`Aborted because master cannot fast-forward to ${versionTag}.`, { cause: error });
	}
};

const ensureCleanWorktree = () => {
	const status = runGit(['status', '--porcelain'], 'pipe').trim();
	if (status) throw new Error('Working tree must be clean before bumping version.');
};

const collectVersionChanges = (version: string, check = false) => versionFiles(version, check).flatMap(item => {
	if (check && item.writeOnly) return [];
	const fullPath = path.join(root, item.path);
	const before = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');
	const after = item.replace(before);
	return after === before ? [] : [{ path: fullPath, content: after }];
});

// Keep only entries introduced or edited after the selected release base.
export const carryUnreleased = (base: string, current: string, released: string, file: string): string => {
	const parts = (text: string) => {
		const match = /^([\s\S]*?## \[Unreleased\]\n)([\s\S]*?)(?=\n## \[)/.exec(text);
		if (!match) throw new Error(`Missing Unreleased section: ${file}`);
		return { prefix: match[1], body: match[2], rest: text.slice(match[0].length) };
	};
	const old = parts(base);
	const next = parts(current);
	const stable = parts(released);
	if (old.rest !== next.rest) throw new Error(`Release history changed after base: ${file}`);
	const sections = (body: string) => new Map([...body.matchAll(/^### ([^\n]+)\n([\s\S]*?)(?=^### |$(?![\s\S]))/gm)].map(match => [match[1], match[2]]));
	const before = sections(old.body);
	const after = sections(next.body);
	if (CHANGELOG_SECTIONS.some(section => !before.has(section) || !after.has(section))) throw new Error(`Unexpected changelog sections: ${file}`);
	const entries = (body: string) => [...body.matchAll(/^- [^\n]*(?:\n(?!- )[^\n]*)*/gm)].map(match => match[0].trimEnd()).filter(item => !isEmptyChangelogLine(item));
	const empty = file.includes('/ko-kr/') ? '없음' : 'None';
	const body = CHANGELOG_SECTIONS.map(section => {
		const previous = entries(before.get(section)!);
		const pending = entries(after.get(section)!).filter(entry => {
			const index = previous.indexOf(entry);
			if (index < 0) return true;
			previous.splice(index, 1);
			return false;
		});
		return `### ${section}\n\n${pending.length ? pending.join('\n\n') : `- ${empty}`}`;
	}).join('\n\n');
	return `${next.prefix}\n${body}\n${stable.rest}`;
};

const runBaseBuild = async (version: string, development: boolean) => {
	await withGeneratedOutputLock(async () => {
		const changes = development
			? [{ path: path.join(root, 'VERSION'), content: `${version}+\n` }, { path: path.join(root, 'src/template/docs/TODO.md'), content: removeCompletedTodoItems(fs.readFileSync(path.join(root, 'src/template/docs/TODO.md'), 'utf8')) }]
			: collectVersionChanges(version);
		const sources = new Map(changes.map(file => [file.path, file.content]));
		publishGeneratedFiles([...changes, ...await buildGeneratedFiles(development ? `${version}+` : version, sources)]);
		runGit(['add', ...releaseFiles]);
	});
	runGit(['commit', '-m', development ? `chore: resume development after ${version}` : `chore: bump version to ${version}`]);
};

const runBaseRelease = async (options: ReturnType<typeof parseReleaseArgs>, base: string) => {
	const { version, forceVersion, fastForwardMaster: promoteMaster, pushMaster } = options;
	const tag = `v${version}`;
	ensureCleanWorktree();
	const devHead = runGit(['rev-parse', 'refs/heads/dev'], 'pipe').trim();
	const entrySource = fs.readFileSync(path.join(root, 'scripts', 'bump-version.ts'), 'utf8');
	const entryName = `.ytcb-release-entry-${process.pid}.ts`;
	try { runGit(['merge-base', '--is-ancestor', base, devHead], 'pipe'); }
	catch { throw new Error('--base must be a commit in dev history.'); }
	if (runGit(['rev-parse', `${base}^{commit}`], 'pipe').trim() !== base) throw new Error('--base must name a commit.');
	if (runGit(['tag', '--list', tag], 'pipe').trim()) throw new Error(`Tag already exists: ${tag}`);
	assertVersionNotDowngraded(version, parseVersion(runGit(['show', `${base}:VERSION`], 'pipe'), true), forceVersion);
	assertVersionNotDowngraded(version, parseVersion(runGit(['show', `${devHead}:VERSION`], 'pipe'), true), forceVersion);
	if (promoteMaster) {
		ensureMasterCanFastForward();
		try { runGit(['merge-base', '--is-ancestor', 'refs/heads/master', base], 'pipe'); }
		catch { throw new Error('master must be an ancestor of the release base.'); }
	}
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ytcb-release-'));
	const tree = path.join(temp, 'tree');
	let added = false;
	let releaseCommit = '';
	try {
		runGit(['worktree', 'add', '--detach', tree, base]);
		added = true;
		fs.symlinkSync(path.join(root, 'node_modules'), path.join(tree, 'node_modules'), 'dir');
		const entry = path.join(tree, 'scripts', entryName);
		fs.writeFileSync(entry, entrySource, { flag: 'wx' });
		execFileSync(process.execPath, ['--import', 'jiti/register', entry, version], { cwd: tree, env: { ...process.env, YTCB_BASE_BUILD: 'release' }, stdio: 'inherit' });
		releaseCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: tree, encoding: 'utf8' }).trim();
	} finally {
		if (added) runGit(['worktree', 'remove', '--force', tree]);
		fs.rmSync(temp, { recursive: true, force: true });
	}
	const changelogs = ['src/template/docs/CHANGELOG.md', 'src/template/docs/ko-kr/CHANGELOG.md'];
	const updates = changelogs.map(file => ({ file, text: carryUnreleased(
		runGit(['show', `${base}:${file}`], 'pipe'), runGit(['show', `${devHead}:${file}`], 'pipe'),
		runGit(['show', `${releaseCommit}:${file}`], 'pipe'), file
	) }));
	ensureReleaseBranch();
	ensureCleanWorktree();
	if (runGit(['rev-parse', 'HEAD'], 'pipe').trim() !== devHead) throw new Error('dev changed during release; retry.');
	runGit(['tag', tag, releaseCommit]);
	try {
		runGit(['merge', '--no-commit', '--no-ff', '-s', 'ours', releaseCommit]);
		for (const update of updates) fs.writeFileSync(path.join(root, update.file), update.text, 'utf8');
		const entry = path.join(root, 'scripts', entryName);
		fs.writeFileSync(entry, entrySource, { flag: 'wx' });
		try {
			execFileSync(process.execPath, ['--import', 'jiti/register', entry, version], { cwd: root, env: { ...process.env, YTCB_BASE_BUILD: 'development', [releaseHookLockEnv]: releaseLockPath }, stdio: 'inherit' });
		} finally { fs.rmSync(entry, { force: true }); }
	} catch (error) {
		throw new Error(`Release ${tag} created but dev integration failed. Inspect git status and preserve any work before running git merge --abort. If dev still points to ${devHead}, delete the local tag with git tag -d ${tag} and retry the release. If the merge committed, inspect dev and ${tag} before proceeding. Do not use --resume-dev for this recovery.`, { cause: error });
	}
	if (promoteMaster) fastForwardMaster(tag);
	runGit(releasePushCommand(tag, pushMaster));
};

const release = async ({ version, forceVersion, resumeDevelopment, fastForwardMaster: promoteMaster, pushMaster }: ReturnType<typeof parseReleaseArgs>) => {
	const versionTag = `v${version}`;
	await withGeneratedOutputLock(() => {
		ensureCleanWorktree();
		const devVersion = parseVersion(runGit(['show', 'refs/heads/dev:VERSION'], 'pipe'), true);
		const tagExists = runGit(['tag', '--list', versionTag], 'pipe').trim();
		if (resumeDevelopment) {
			if (!tagExists || devVersion !== version ||
				runGit(['rev-parse', 'refs/heads/dev'], 'pipe').trim() !== runGit(['rev-parse', `refs/tags/${versionTag}^{commit}`], 'pipe').trim()) {
				throw new Error('--resume-dev requires a clean dev checkout at the existing release tag and plain release VERSION.');
			}
		} else {
			assertVersionNotDowngraded(version, devVersion, forceVersion);
			if (tagExists) throw new Error(`Tag already exists: ${versionTag}`);
		}
		if (promoteMaster) ensureMasterCanFastForward();
	});
	ensureReleaseBranch();

	if (!resumeDevelopment) {
		await withGeneratedOutputLock(async () => {
			ensureCleanWorktree();
			const changes = collectVersionChanges(version);
			const sources = new Map(changes.map(file => [file.path, file.content]));
			publishGeneratedFiles([...changes, ...await buildGeneratedFiles(version, sources)]);
			runGit(['add', ...releaseFiles]);
		});
		runGit(['commit', '-m', `chore: bump version to ${version}`]);
		runGit(['tag', versionTag]);
	}

	const development = `${version}+`;
	await withGeneratedOutputLock(async () => {
		ensureCleanWorktree();
		if (resumeDevelopment && (
			collectVersionChanges(version, true).length ||
			findOutdatedGeneratedFiles(await buildGeneratedFiles(version)).length
		)) throw new Error('Cannot resume from a release tag with outdated version files or generated output.');
		try {
			const generated = await buildGeneratedFiles(development);
			publishGeneratedFiles([{ path: path.join(root, 'VERSION'), content: development + '\n' }, ...generated]);
		} catch (error) {
			throw new Error(`Development build failed after release ${versionTag}. Inspect the worktree; when clean, retry with npm run bump:version -- ${version} -- --resume-dev.`, { cause: error });
		}
		runGit(['add', 'VERSION', 'ytblockhandlecomments.js', ...documentOutputs]);
	});
	runGit(['commit', '-m', `chore: resume development after ${version}`]);
	if (promoteMaster) fastForwardMaster(versionTag);
	runGit(releasePushCommand(versionTag, pushMaster));
	const refs = pushMaster ? 'origin/dev, origin/master, and tag' : 'origin/dev and tag';
	console.log(`Released ${version}, tagged ${versionTag}, resumed dev at ${development}, and pushed ${refs}.`);
};

const main = async () => {
	if (process.env.YTCB_BASE_BUILD) {
		await runBaseBuild(parseVersion(process.argv[2]), process.env.YTCB_BASE_BUILD === 'development');
		return;
	}
	const options = parseReleaseArgs(process.argv.slice(2));
	if (options.base) {
		await withGeneratedOutputLock(() => runBaseRelease(options, options.base!), releaseLockPath);
		return;
	}
	if (!options.check) {
		await withGeneratedOutputLock(() => release(options), releaseLockPath);
		return;
	}
	const { version, forceVersion } = options;
	assertVersionNotDowngraded(version, readVersion(), forceVersion);
	if (collectVersionChanges(version, true).length) {
		throw new Error(`Version docs are not bumped to ${version}. Run npm run bump:version -- ${version}`);
	}
};

if (process.argv[1] && (path.resolve(process.argv[1]) === path.resolve('scripts/bump-version.ts') || (process.env.YTCB_BASE_BUILD && path.basename(process.argv[1]).startsWith('.ytcb-release-entry-')))) {
	main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); });
}
