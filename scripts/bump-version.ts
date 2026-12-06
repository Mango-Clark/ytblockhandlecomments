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
const usage = 'Usage: npm run bump:version -- <MAJOR.MINOR.PATCH> [--check] [--force-version] [--ff-master] [--push-master] [--resume-dev] [--base <SHA>] [--release-commit <SHA> ...]';
const isCommitId = (value: string | undefined): value is string => /^[0-9a-f]{40}$/.test(value || '');

export const parseReleaseArgs = (args: string[]) => {
	const flags = new Set<string>();
	let version = '';
	let hasSeparator = false;
	let base: string | undefined;
	const releaseCommits: string[] = [];
	for (let index = 0; index < args.length; index += 1) {
		const arg = args[index];
		const next = args[index + 1];
		if (arg === '--base' && !base && isCommitId(next)) {
			base = next;
			index += 1;
			continue;
		}
		if (arg === '--release-commit' && isCommitId(next) && !releaseCommits.includes(next)) {
			releaseCommits.push(next);
			index += 1;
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
	if (releaseCommits.length && (check || resumeDevelopment)) throw new Error('--release-commit cannot be combined with --check or --resume-dev.');
	if (check && resumeDevelopment) throw new Error('--resume-dev cannot be combined with --check.');
	return {
		version,
		...(base ? { base } : {}),
		releaseCommits,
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

export const releasePushCommand = (tag: string, dev: string, tagObject: string, master?: string): string[] => [
	'push', '--atomic', '--no-follow-tags', 'origin', `${dev}:refs/heads/dev`, `${tagObject}:refs/tags/${tag}`,
	...(master ? [`${master}:refs/heads/master`] : [])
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

const isEmptyChangelogLine = (line: string): boolean => /^-\s+(?:None|없음)\s*$/.test(line);

const cleanReleaseBody = (body: string): string => CHANGELOG_SECTIONS.reduce((current, section) => {
	const pattern = new RegExp(`(### ${section}\\n\\n)([\\s\\S]*?)(?=\\n\\n### |$)`, 'g');
	return current.replace(pattern, (match: string, heading: string, sectionBody: string) => {
		const lines = sectionBody.split('\n');
		const hasRealEntry = lines.some(line => /^-\s+/.test(line) && !isEmptyChangelogLine(line));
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

const ensureMasterCanFastForward = (target: string) => {
	const currentPath = runGit(['rev-parse', '--show-toplevel'], 'pipe').replace(/\r?\n$/, '');
	const masterWorktree = findOtherMasterWorktree(runGit(['worktree', 'list', '--porcelain', '-z'], 'pipe'), currentPath);
	if (masterWorktree) throw new Error('Aborted before release because master is checked out at ' + masterWorktree);
	try {
		runGit(['merge-base', '--is-ancestor', 'refs/heads/master', target], 'pipe');
	} catch {
		throw new Error(`master cannot fast-forward to ${target}. Inspect with git log --left-right --oneline master...${target}.`);
	}
};

const fastForwardMaster = (commit: string, tag: string) => {
	try {
		runGit(['fetch', '--no-tags', '--no-write-fetch-head', '--no-recurse-submodules', '.', `${commit}:refs/heads/master`]);
	} catch (error) {
		throw new Error(`master cannot fast-forward to ${tag}.`, { cause: error });
	}
};

const ensureCleanWorktree = () => {
	const status = runGit(['status', '--porcelain', '--untracked-files=normal'], 'pipe').trim();
	if (status) throw new Error('Working tree must be clean before bumping version.');
};

const collectVersionChanges = (version: string, check = false) => versionFiles(version, check).flatMap(item => {
	if (check && item.writeOnly) return [];
	const fullPath = path.join(root, item.path);
	const before = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');
	const after = item.replace(before);
	return after === before ? [] : [{ path: fullPath, content: after }];
});

const changelogTemplates = documentOutputs.filter(file => file.endsWith('/CHANGELOG.md')).map(file => `src/template/${file}`);
const generatedOutputs = ['ytblockhandlecomments.js', ...documentOutputs];
const regeneratedFiles = new Set(['VERSION', ...changelogTemplates, ...generatedOutputs]);

const changelogParts = (source: string, file: string) => {
	const text = source.replace(/\r\n/g, '\n');
	const match = /^## \[Unreleased\]\n([\s\S]*?)(?=\n## \[)/m.exec(text);
	if (!match) throw new Error(`Missing Unreleased section: ${file}`);
	if (text.match(/^## \[Unreleased\]\s*$/gm)?.length !== 1) throw new Error(`Duplicate Unreleased section: ${file}`);
	const sections = new Map<string, string[]>();
	const seen = new Set<string>();
	const headings = [...match[1].matchAll(/^### ([^\n]+)\n([\s\S]*?)(?=^### |(?![\s\S]))/gm)];
	if (headings.length !== CHANGELOG_SECTIONS.length || match[1].slice(0, headings[0]?.index).trim()) {
		throw new Error(`Unexpected Unreleased structure: ${file}`);
	}
	for (const [, section, body] of headings) {
		if (!CHANGELOG_SECTIONS.includes(section) || sections.has(section) ||
			body.split('\n').some(line => line.trim() && !line.startsWith('- ') && !/^\s+\S/.test(line))) {
			throw new Error(`Unexpected Unreleased structure: ${file}`);
		}
		const entries = body.replace(/^\s*\n/, '').split(/\n(?=- )/).map(entry => entry.trimEnd()).filter(Boolean);
		if (entries.some(entry => !entry.startsWith('- '))) throw new Error(`Unexpected Unreleased entry: ${file}`);
		const pending = entries.filter(entry => !isEmptyChangelogLine(entry));
		for (const entry of pending) {
			if (seen.has(entry)) throw new Error(`Duplicate Unreleased entry: ${file}`);
			seen.add(entry);
		}
		sections.set(section, pending);
	}
	return { prefix: text.slice(0, match.index), sections, history: text.slice(match.index + match[0].length) };
};

export const carryUnreleased = (base: string, current: string, releaseParent: string, released: string, file: string): string => {
	const old = changelogParts(base, file);
	const dev = changelogParts(current, file);
	const release = changelogParts(releaseParent, file);
	const stable = changelogParts(released, file);
	if (old.history !== dev.history || old.history !== release.history) {
		throw new Error(`Release history changed after the release base: ${file}. Reconcile the changelog before releasing.`);
	}
	if (dev.prefix !== old.prefix && release.prefix !== old.prefix && dev.prefix !== release.prefix) {
		throw new Error(`Both branches changed the changelog introduction: ${file}.`);
	}
	const empty = file.includes('/ko-kr/') ? '없음' : 'None';
	const body = CHANGELOG_SECTIONS.map(section => {
		const before = old.sections.get(section)!;
		const currentEntries = dev.sections.get(section)!;
		const shipped = release.sections.get(section)!;
		if (before.some(entry => !currentEntries.includes(entry) || !shipped.includes(entry))) {
			throw new Error(`A branch edited or removed a pre-base ${section} entry: ${file}. Reconcile the changelog before releasing.`);
		}
		const pending = currentEntries.filter(entry => !before.includes(entry) && !shipped.includes(entry));
		if (pending.some(entry => [...release.sections].some(([category, entries]) => category !== section && entries.includes(entry)))) {
			throw new Error(`Conflicting release and dev categories for an Unreleased entry: ${file}.`);
		}
		return `### ${section}\n\n${pending.length ? pending.join('\n\n') : `- ${empty}`}`;
	}).join('\n\n');
	const prefix = release.prefix === old.prefix ? dev.prefix : release.prefix;
	return `${prefix}## [Unreleased]\n\n${body}\n${stable.history}`;
};

const splitGitPaths = (output: string) => output.split('\0').filter(Boolean);
const getCommit = (ref: string) => runGit(['rev-parse', '--verify', `${ref}^{commit}`], 'pipe').trim();
const showFile = (commit: string, file: string) => runGit(['show', `${commit}:${file}`], 'pipe');
const ensureManagedFilesAreRegular = (commit: string) => {
	const records = splitGitPaths(runGit(['ls-tree', '-r', '-t', '-z', commit, '--', ...regeneratedFiles], 'pipe'));
	const modes = new Map(records.map(record => [record.split('\t')[1], record.split(' ')[0]] as const)
		.filter(([file]) => regeneratedFiles.has(file)));
	const unexpected = [...modes].filter(([, mode]) => mode !== '100644').map(([file]) => file);
	unexpected.push(...['VERSION', ...changelogTemplates].filter(file => !modes.has(file)));
	if (unexpected.length) throw new Error(`Release-managed files must be regular tracked files at ${commit}: ${unexpected.join(', ')}`);
};

const changelogUpdates = (base: string, dev: string, commit: string) => {
	const parent = getCommit(`${commit}^`);
	return changelogTemplates.map(file => ({
		path: path.join(root, file),
		content: carryUnreleased(showFile(base, file), showFile(dev, file), showFile(parent, file), showFile(commit, file), file)
	}));
};

const isAutomaticChangelogMerge = (base: string, dev: string, release: string, staged: string) => {
	if (staged === dev || staged === release) return true;
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ytcb-changelog-'));
	try {
		const files = [dev, base, release].map((content, index) => {
			const file = path.join(temp, String(index));
			fs.writeFileSync(file, content);
			return file;
		});
		return runGit(['merge-file', '--stdout', ...files], 'pipe') === staged;
	} catch {
		return false;
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
};

const gitStatePath = (name: string) => runGit(['rev-parse', '--path-format=absolute', '--git-path', name], 'pipe').replace(/\r?\n$/, '');
const mergeHead = () => {
	const file = gitStatePath('MERGE_HEAD');
	return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
};

const ensureDevAt = (commit: string, merge = '') => {
	if (runGit(['branch', '--show-current'], 'pipe').trim() !== 'dev' || getCommit('HEAD') !== commit || mergeHead() !== merge) {
		throw new Error('dev or its merge state changed during the release. Inspect git status before retrying.');
	}
};

const ensureNoOtherGitOperation = () => {
	for (const name of ['CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-apply', 'rebase-merge', 'sequencer']) {
		if (fs.existsSync(gitStatePath(name))) throw new Error(`Finish the current Git operation before releasing: ${name}`);
	}
};

const buildRelease = async (version: string) => {
	await withGeneratedOutputLock(async () => {
		ensureManagedFilesAreRegular(getCommit('HEAD'));
		for (const file of changelogTemplates) {
			const source = fs.readFileSync(path.join(root, file), 'utf8');
			changelogParts(source, file);
			if (source.includes(`## [${version}] - `)) throw new Error(`Release already listed in ${file}: ${version}`);
		}
		const changes = collectVersionChanges(version);
		const sources = new Map(changes.map(file => [file.path, file.content]));
		publishGeneratedFiles([...changes, ...await buildGeneratedFiles(version, sources)]);
		runGit(['add', ...releaseFiles]);
	});
	runGit(['commit', '-m', `chore: bump version to ${version}`]);
};

type DevelopmentBuild = {
	dev: string;
	merge: string;
	updates: ReturnType<typeof changelogUpdates>;
};

const runReleaseBuild = (source: string, tree: string, env: typeof process.env, version: string, development?: DevelopmentBuild) => {
	// Load the builder from the selected tree, including any changes brought in by the merge.
	const entry = path.join(tree, 'scripts', `.ytcb-release-entry-${crypto.randomUUID()}.ts`);
	fs.writeFileSync(entry, source, { flag: 'wx' });
	try {
		execFileSync(process.execPath, ['--import', 'jiti/register', entry, version], {
			cwd: tree, env: { ...env, YTCB_RELEASE_BUILD: development ? 'development' : 'stable' },
			input: development ? JSON.stringify(development) : '', stdio: ['pipe', 'inherit', 'inherit']
		});
	} finally {
		fs.rmSync(entry, { force: true });
	}
};

const temporaryRelease = (version: string, base: string, releaseCommits: string[], saveRelease: (commit: string) => void) => {
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ytcb-release-'));
	const tree = path.join(temp, 'tree');
	const branch = `release-tmp-${version}-${crypto.randomUUID()}`;
	const env = { ...process.env };
	for (const key of runGit(['rev-parse', '--local-env-vars'], 'pipe').trim().split('\n')) delete env[key];
	const gitInTree = (args: string[]) => execFileSync('git', args, { cwd: tree, env, encoding: 'utf8', stdio: 'inherit' });
	let branchAdded = false;
	try {
		runGit(['branch', '--no-track', branch, base]);
		branchAdded = true;
		runGit(['worktree', 'add', tree, branch]);
		fs.symlinkSync(path.join(root, 'node_modules'), path.join(tree, 'node_modules'), 'junction');
		for (const commit of releaseCommits) gitInTree(['cherry-pick', commit]);
		runReleaseBuild(fs.readFileSync(path.join(root, 'scripts', 'bump-version.ts'), 'utf8'), tree, env, version);
		saveRelease(getCommit(`refs/heads/${branch}`));
	} finally {
		// Git can register a worktree even when its post-checkout hook fails.
		if (fs.existsSync(path.join(tree, '.git'))) runGit(['worktree', 'remove', '--force', tree]);
		if (branchAdded) runGit(['branch', '-D', branch]);
		fs.rmSync(temp, { recursive: true, force: true });
	}
};

const resumeCommand = ({ version, forceVersion, fastForwardMaster, pushMaster }: ReturnType<typeof parseReleaseArgs>) =>
	`npm run bump:version -- ${version} -- --resume-dev${forceVersion ? ' --force-version' : ''}${pushMaster ? ' --push-master' : fastForwardMaster ? ' --ff-master' : ''}`;

const buildDevelopment = async (version: string, { dev, merge, updates }: DevelopmentBuild) => {
	await withGeneratedOutputLock(async () => {
		if (!merge && (collectVersionChanges(version, true).length ||
			findOutdatedGeneratedFiles(await buildGeneratedFiles(version)).length)) {
			throw new Error('Cannot resume from a release tag with outdated version files or generated output.');
		}
		const development = `${version}+`;
		const todo = path.join(root, 'src/template/docs/TODO.md');
		const changes = [
			...updates,
			{ path: path.join(root, 'VERSION'), content: `${development}\n` },
			{ path: todo, content: removeCompletedTodoItems(fs.readFileSync(todo, 'utf8')) }
		];
		const sources = new Map(changes.map(file => [file.path, file.content]));
		const generated = await buildGeneratedFiles(development, sources);
		ensureDevAt(dev, merge);
		publishGeneratedFiles([...changes, ...generated]);
		runGit(['add', '--', ...changes.map(file => path.relative(root, file.path)), ...generatedOutputs]);
	});
};

const completedDevelopment = (dev: string, release: string, version: string, subject: string): string | undefined => {
	const commits = runGit(['log', '--first-parent', '--fixed-strings', `--grep=${subject}`,
		'--format=%H%x09%P%x09%s', `${release}..${dev}`], 'pipe').trim();
	for (const line of commits.split('\n')) {
		const [commit, parents, title] = line.split('\t');
		if (title !== subject) continue;
		const [first, second, third] = parents.split(' ');
		if (!third && (second === release || (!second && first === release)) &&
			showFile(commit, 'VERSION').trim() === `${version}+`) return commit;
	}
};

const integrateDevelopment = (version: string, dev: string, commit: string, tag: string, forceVersion: boolean) => {
	const pendingMerge = mergeHead();
	ensureDevAt(dev, pendingMerge);
	if (pendingMerge && pendingMerge !== commit) throw new Error(`A different merge is in progress. Expected ${tag}.`);
	const subject = `chore: resume development after ${version}`;
	const legacy = dev === commit;
	if (!pendingMerge) {
		ensureCleanWorktree();
		const completed = completedDevelopment(dev, commit, version, subject);
		if (completed) return completed;
	}
	assertVersionNotDowngraded(version, parseVersion(showFile(dev, 'VERSION'), true), forceVersion);

	const base = legacy ? '' : runGit(['merge-base', '--all', dev, commit], 'pipe').trim();
	if (!legacy && (!isCommitId(base) || base === commit)) throw new Error(`Cannot identify the dev base for ${tag}.`);
	if (!legacy) for (const ref of new Set([base, dev, commit])) ensureManagedFilesAreRegular(ref);
	const updates = legacy ? [] : changelogUpdates(base, dev, commit);
	const source = fs.readFileSync(path.join(root, 'scripts', 'bump-version.ts'), 'utf8');
	if (!pendingMerge && !legacy) {
		try {
			runGit(['merge', '--no-commit', '--no-ff', '--no-autostash', commit]);
		} catch (error) {
			if (mergeHead() !== commit) throw error;
		}
	}

	const unmerged = new Map<string, number>();
	for (const record of splitGitPaths(runGit(['ls-files', '--unmerged', '-z'], 'pipe'))) {
		const separator = record.indexOf('\t');
		const file = record.slice(separator + 1);
		const regular = /^100(?:644|755) /.test(record);
		unmerged.set(file, regular && (unmerged.get(file) ?? 0) >= 0 ? (unmerged.get(file) ?? 0) + 1 : -1);
	}
	const structural = [...unmerged].filter(([file, count]) => regeneratedFiles.has(file) && count !== 3);
	if (structural.length) {
		throw new Error(`Cannot regenerate paths with structural merge conflicts: ${structural.map(([file]) => file).join(', ')}. Inspect the merge and reconcile the source histories.`);
	}
	const manual = [...unmerged].filter(([file]) => !regeneratedFiles.has(file));
	if (manual.length) throw new Error(`Resolve and stage these merge conflicts: ${manual.map(([file]) => file).join(', ')}`);
	const staged = splitGitPaths(runGit(['ls-files', '--stage', '-z', '--', ...regeneratedFiles], 'pipe'));
	const stagedPaths = new Set(staged.map(record => record.split('\t')[1]));
	if (staged.some(record => !record.startsWith('100644 ')) || [...stagedPaths].some(file => !regeneratedFiles.has(file)) ||
		['VERSION', ...changelogTemplates].some(file => !stagedPaths.has(file))) {
		throw new Error('Release-managed paths must stay regular tracked files during the merge. Inspect the staged changes.');
	}
	if (pendingMerge) for (const { path: absolute, content } of updates) {
		const file = path.relative(root, absolute).replaceAll('\\', '/');
		if (unmerged.has(file)) continue;
		const staged = runGit(['show', `:${file}`], 'pipe');
		if (staged !== content && !isAutomaticChangelogMerge(showFile(base, file), showFile(dev, file), showFile(commit, file), staged)) {
			throw new Error(`Staged changelog differs from the automatic resolution: ${file}. Inspect it before retrying.`);
		}
	}
	const unstaged = splitGitPaths(runGit(['diff', '--name-only', '-z'], 'pipe')).filter(file => !unmerged.has(file));
	if (unstaged.length || runGit(['ls-files', '--others', '--exclude-standard', '-z'], 'pipe')) {
		throw new Error('Review and stage the intended merge resolutions before resuming.');
	}

	const merge = legacy ? '' : commit;
	runReleaseBuild(source, root, process.env, version, { dev, merge, updates });
	ensureDevAt(dev, merge);
	runGit(['commit', '-m', subject]);
	return getCommit('HEAD');
};

const release = async (options: ReturnType<typeof parseReleaseArgs>) => {
	await withGeneratedOutputLock(() => {});
	const { version, forceVersion, resumeDevelopment, fastForwardMaster: promoteMaster, pushMaster, releaseCommits } = options;
	const tag = `v${version}`;
	const tagRef = `refs/tags/${tag}`;
	const tagExists = Boolean(runGit(['tag', '--list', tag], 'pipe').trim());
	ensureNoOtherGitOperation();
	if (!resumeDevelopment || !mergeHead()) {
		ensureCleanWorktree();
		if (mergeHead()) throw new Error('Finish the current Git merge before releasing.');
		ensureReleaseBranch();
		ensureCleanWorktree();
	} else if (runGit(['branch', '--show-current'], 'pipe').trim() !== 'dev') {
		throw new Error('--resume-dev requires the dev checkout for an in-progress merge.');
	}
	const dev = getCommit('refs/heads/dev');
	if (resumeDevelopment) {
		if (!tagExists) throw new Error(`No release tag to resume: ${tag}`);
	} else {
		if (tagExists) throw new Error(`Tag already exists: ${tag}`);
		const base = options.base ?? dev;
		if (getCommit(base) !== base) throw new Error('--base must name a commit.');
		try { runGit(['merge-base', '--is-ancestor', base, dev], 'pipe'); }
		catch { throw new Error('--base must be a commit in dev history.'); }
		for (const commit of releaseCommits) {
			if (getCommit(commit) !== commit) throw new Error('--release-commit must name a commit.');
		}
		assertVersionNotDowngraded(version, parseVersion(showFile(base, 'VERSION'), true), forceVersion);
		assertVersionNotDowngraded(version, parseVersion(showFile(dev, 'VERSION'), true), forceVersion);
		for (const ref of new Set([base, dev])) ensureManagedFilesAreRegular(ref);
		if (promoteMaster) ensureMasterCanFastForward(base);
		temporaryRelease(version, base, releaseCommits, commit => {
			ensureCleanWorktree();
			ensureDevAt(dev);
			ensureManagedFilesAreRegular(commit);
			changelogUpdates(base, dev, commit);
			runGit(['tag', tag, commit]);
		});
	}

	const commit = getCommit(tagRef);
	const tagObject = runGit(['rev-parse', tagRef], 'pipe').trim();
	if (parseVersion(showFile(commit, 'VERSION')) !== version ||
		runGit(['show', '-s', '--format=%s', commit], 'pipe').trim() !== `chore: bump version to ${version}`) {
		throw new Error(`${tag} does not point to the version bump commit for ${version}.`);
	}
	try {
		if (promoteMaster) ensureMasterCanFastForward(commit);
		const development = integrateDevelopment(version, dev, commit, tag, forceVersion);
		if (promoteMaster) fastForwardMaster(commit, tag);
		runGit(releasePushCommand(tag, development, tagObject, pushMaster ? commit : undefined));
		console.log(`Released ${version}, tagged ${tag}, resumed dev at ${version}+, and pushed to origin.`);
	} catch (error) {
		throw new Error(`${error instanceof Error ? error.message : String(error)}\n${tag} is available locally. After fixing the issue, run: ${resumeCommand(options)}`, { cause: error });
	}
};

const main = async () => {
	if (path.basename(process.argv[1]).startsWith('.ytcb-release-entry-')) {
		const version = parseVersion(process.argv[2]);
		if (process.env.YTCB_RELEASE_BUILD === 'development') {
			await buildDevelopment(version, JSON.parse(fs.readFileSync(0, 'utf8')) as DevelopmentBuild);
		} else {
			await buildRelease(version);
		}
		return;
	}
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

if (process.argv[1] && (path.resolve(process.argv[1]) === path.resolve('scripts/bump-version.ts') || (process.env.YTCB_RELEASE_BUILD && path.basename(process.argv[1]).startsWith('.ytcb-release-entry-')))) {
	main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); });
}
