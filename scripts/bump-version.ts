import fs from 'node:fs';
import path from 'node:path';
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
const usage = 'Usage: npm run bump:version -- <MAJOR.MINOR.PATCH> [--check] [--force-version] [--ff-master] [--push-master] [--resume-dev]';

export const parseReleaseArgs = (args: string[]) => {
	const flags = new Set<string>();
	let version = '';
	let hasSeparator = false;
	for (const arg of args) {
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
	if (check && resumeDevelopment) throw new Error('--resume-dev cannot be combined with --check.');
	return {
		version,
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
	const normalized = file.replaceAll('\\', '/');
	const locale = LOCALES.find(({ code }) => normalized.includes(`/docs/${code}/`))?.code || 'en-us';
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
	...LOCALES.map(({ code }) => {
		const path = code === 'en-us' ? 'src/template/docs/CHANGELOG.md' : `src/template/docs/${code}/CHANGELOG.md`;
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
	const options = parseReleaseArgs(process.argv.slice(2));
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

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve('scripts/bump-version.ts')) {
	main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); });
}
