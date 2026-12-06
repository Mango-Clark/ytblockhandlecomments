import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { releaseChangelog } from '../scripts/bump-version.ts';

const project = process.cwd();
const version = '1.8.0';
const tag = `v${version}`;
const changelogs = ['src/template/docs/CHANGELOG.md', 'src/template/docs/ko-kr/CHANGELOG.md'];

const command = (cwd: string, executable: string, args: string[]): string => execFileSync(executable, args, {
	cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']
}).trim();

const withRepo = (run: (repo: ReturnType<typeof setupRepo>) => void) => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ytcb-release-test-'));
	try { run(setupRepo(directory)); }
	finally { fs.rmSync(directory, { recursive: true, force: true }); }
};

const setupRepo = (directory: string) => {
	const repository = path.join(directory, 'repo');
	const origin = path.join(directory, 'origin.git');
	fs.mkdirSync(repository);
	const files = command(project, 'git', ['ls-files', '-z']).split('\0').filter(Boolean);
	for (const file of files) {
		const destination = path.join(repository, file);
		fs.mkdirSync(path.dirname(destination), { recursive: true });
		fs.copyFileSync(path.join(project, file), destination);
	}
	fs.symlinkSync(path.join(project, 'node_modules'), path.join(repository, 'node_modules'), 'junction');
	const git = (...args: string[]) => command(repository, 'git', args);
	const remote = (...args: string[]) => command(origin, 'git', args);
	const npm = (...args: string[]) => command(repository, 'npm', args);
	const bump = (...args: string[]) => spawnSync('npm', ['run', 'bump:version', '--', version, ...args], {
		cwd: repository, encoding: 'utf8', timeout: 120_000
	});
	const write = (file: string, content: string) => {
		const target = path.join(repository, file);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, content);
	};
	const append = (file: string, content: string) => fs.appendFileSync(path.join(repository, file), content);
	const log = (entry: string) => {
		for (const file of changelogs) write(file, fs.readFileSync(path.join(repository, file), 'utf8').replace('### Added\n', `### Added\n\n- ${entry}\n`));
	};
	const commit = (message: string, ...files: string[]) => {
		git('add', ...files);
		git('commit', '-m', message);
		return git('rev-parse', 'HEAD');
	};
	const setHook = (directory: string, file: string, content?: string) => {
		const script = path.join(directory, 'hooks', file);
		if (!content) return fs.rmSync(script);
		fs.writeFileSync(script, `#!/bin/sh\n${content}\n`);
		fs.chmodSync(script, 0o755);
	};
	git('init', '-b', 'dev');
	append('.git/info/exclude', '\nnode_modules\n');
	git('config', 'core.hooksPath', path.join(repository, '.git', 'hooks'));
	git('config', 'commit.gpgSign', 'false');
	git('config', 'tag.gpgSign', 'false');
	git('config', 'user.name', 'Release Test');
	git('config', 'user.email', 'release-test@example.invalid');
	const baseline = commit('baseline', '.');
	git('branch', 'master', baseline);
	command(directory, 'git', ['init', '--bare', origin]);
	remote('config', 'core.hooksPath', path.join(origin, 'hooks'));
	git('remote', 'add', 'origin', origin);
	git('push', '-u', 'origin', 'dev', 'master');
	const assertCleanResources = () => {
		assert.equal(git('branch', '--list', 'release-tmp-*'), '');
		assert.equal(git('worktree', 'list', '--porcelain').match(/^worktree /gm)?.length, 1);
	};
	const read = (file: string) => fs.readFileSync(path.join(repository, file), 'utf8');
	const hook = (file: string, content?: string) => setHook(path.join(repository, '.git'), file, content);
	const remoteHook = (file: string, content?: string) => setHook(origin, file, content);
	return { git, remote, npm, bump, read, write, append, log, commit, hook, remoteHook, baseline, assertCleanResources };
};

type BumpResult = ReturnType<ReturnType<typeof setupRepo>['bump']>;
const passed = (result: BumpResult) => assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
const failed = (result: BumpResult, message: RegExp) => {
	assert.equal(result.status, 1, `${result.stdout}\n${result.stderr}`);
	assert.match(result.stderr, message);
};

test('normal releases merge into dev, promote master and resume a rejected atomic push', () => withRepo(repo => {
	const { git, remote, npm, bump, baseline, hook, remoteHook, assertCleanResources } = repo;
	hook('pre-commit', 'git rev-parse --verify MERGE_HEAD >/dev/null 2>&1 || git branch --show-current | grep -q "^release-tmp-"');
	remoteHook('update', 'test "$1" != refs/heads/master');
	failed(bump('--push-master'), /--resume-dev --push-master/);
	const stable = git('rev-parse', tag);
	const development = git('rev-parse', 'dev');
	assert.equal(git('rev-list', '--parents', '-n', '1', tag), `${stable} ${baseline}`);
	assert.equal(git('rev-list', '--parents', '-n', '1', 'dev'), `${development} ${baseline} ${stable}`);
	assert.equal(git('rev-parse', 'master'), stable);
	assert.equal(git('show', `${tag}:VERSION`), version);
	assert.equal(git('show', 'dev:VERSION'), `${version}+`);
	assert.equal(remote('rev-parse', 'master'), baseline);
	assert.equal(remote('rev-parse', 'dev'), baseline);
	assert.equal(remote('tag', '--list', tag), '');
	assertCleanResources();
	remoteHook('update');
	hook('pre-commit');
	failed(bump('--push-master'), /Tag already exists/);
	repo.write('after-release.txt', 'local follow-up\n');
	const followUp = repo.commit('local follow-up', 'after-release.txt');
	passed(bump('--resume-dev', '--push-master'));
	passed(bump('--resume-dev', '--push-master'));
	assert.equal(git('rev-parse', 'dev'), followUp);
	assert.equal(git('rev-parse', 'dev^'), development);
	assert.equal(remote('rev-parse', 'dev'), development);
	assert.equal(remote('rev-parse', 'master'), stable);
	assert.equal(remote('rev-parse', tag), stable);
	assert.equal(remote('for-each-ref', '--format=%(refname)'), `refs/heads/dev\nrefs/heads/master\nrefs/tags/${tag}`);
	assert.equal(git('status', '--porcelain'), '');
	assertCleanResources();
	npm('run', 'check:build');
}));

test('legacy resume accepts a tagged bump that is already the dev tip', () => withRepo(repo => {
	const { git, npm, bump, read, write, commit, assertCleanResources } = repo;
	write('VERSION', `${version}\n`);
	for (const file of changelogs) write(file, releaseChangelog(read(file), file, version, '2026-06-24'));
	npm('run', 'build');
	const stable = commit(`chore: bump version to ${version}`, '.');
	git('tag', tag);
	passed(bump('--resume-dev'));
	assert.equal(git('rev-parse', 'dev^'), stable);
	assert.equal(git('show', 'dev:VERSION'), `${version}+`);
	assertCleanResources();
}));

test('a historical release merges supplementary changes while preserving later dev history', () => withRepo(repo => {
	const { git, npm, bump, baseline, write, append, log, commit, hook, assertCleanResources } = repo;
	git('switch', '-c', 'supplement');
	write('supplement.txt', 'included in the release\n');
	log('RELEASE_ONLY_CHANGELOG');
	const supplement = commit('release fix', 'supplement.txt', ...changelogs);
	git('switch', 'dev');
	write('VERSION', '1.7.1+\n');
	append('src/14-bootstrap.ts', '\nconsole.log("AFTER_BASE_ONLY");\n');
	log('AFTER_BASE_CHANGELOG');
	npm('run', 'build');
	const later = commit('later change', '.');
	failed(bump('--base', '0'.repeat(40)), /Needed a single revision/);
	assert.equal(git('rev-parse', 'dev'), later);
	assert.equal(git('tag', '--list', tag), '');

	hook('pre-commit', 'if git rev-parse --verify MERGE_HEAD >/dev/null 2>&1; then exit 1; fi');
	failed(bump('--base', baseline, '--release-commit', supplement, '--ff-master'), /--resume-dev --ff-master/);
	const stable = git('rev-parse', tag);
	assert.equal(git('rev-parse', 'dev'), later);
	assert.equal(git('rev-parse', 'MERGE_HEAD'), stable);
	assertCleanResources();
	hook('pre-commit');
	passed(bump('--resume-dev', '--ff-master'));
	assert.equal(git('rev-parse', `${tag}^^`), baseline);
	assert.equal(git('show', '-s', '--format=%s', `${tag}^`), 'release fix');
	assert.equal(git('rev-parse', 'dev^1'), later);
	assert.equal(git('rev-parse', 'dev^2'), stable);
	assert.equal(git('rev-parse', 'master'), stable);
	assert.equal(repo.remote('rev-parse', 'master'), baseline);
	for (const ref of [tag, 'dev']) assert.equal(git('show', `${ref}:supplement.txt`), 'included in the release');
	for (const file of ['src/14-bootstrap.ts', 'ytblockhandlecomments.js']) {
		assert.doesNotMatch(git('show', `${tag}:${file}`), /AFTER_BASE_ONLY/);
		assert.match(git('show', `dev:${file}`), /AFTER_BASE_ONLY/);
	}
	for (const file of changelogs) {
		assert.doesNotMatch(git('show', `${tag}:${file}`), /AFTER_BASE_CHANGELOG/);
		const changelog = git('show', `dev:${file}`);
		assert.match(changelog, /## \[Unreleased\][\s\S]*AFTER_BASE_CHANGELOG[\s\S]*## \[1\.8\.0\][\s\S]*RELEASE_ONLY_CHANGELOG/);
		assert.equal(changelog.match(/RELEASE_ONLY_CHANGELOG/g)?.length, 1);
	}
	const graph = git('log', '--graph', '--format=%s', `${baseline}..dev`);
	assert.match(graph, /chore: resume development after 1\.8\.0[\s\S]*chore: bump version to 1\.8\.0[\s\S]*release fix[\s\S]*later change/);
	assert.equal(git('status', '--porcelain'), '');
	assertCleanResources();
	npm('run', 'check:build');
}));

test('manual conflicts preserve both sides until staged and master divergence stops preflight', () => withRepo(repo => {
	const { git, bump, baseline, write, commit, assertCleanResources } = repo;
	git('switch', 'master');
	write('divergent.txt', 'master only\n');
	const master = commit('master diverged', 'divergent.txt');
	git('switch', '-c', 'supplement', baseline);
	write('conflict.txt', 'release\n');
	const supplement = commit('release fix', 'conflict.txt');
	git('switch', 'dev');
	write('conflict.txt', 'dev\n');
	const dev = commit('dev fix', 'conflict.txt');
	failed(bump('--base', baseline, '--push-master'), /master cannot fast-forward/);
	assert.equal(git('rev-parse', 'master'), master);
	assert.equal(git('tag', '--list', tag), '');
	assertCleanResources();

	failed(bump('--base', baseline, '--release-commit', supplement), /Resolve and stage these merge conflicts: conflict\.txt/);
	assert.equal(git('rev-parse', 'dev'), dev);
	assert.equal(git('show', ':2:conflict.txt'), 'dev');
	assert.equal(git('show', ':3:conflict.txt'), 'release');
	write('conflict.txt', 'release and dev\n');
	git('add', 'conflict.txt');
	git('rm', '-f', changelogs[0]);
	failed(bump('--resume-dev'), /Release-managed paths must stay regular tracked files/);
	assert.equal(git('status', '--porcelain', '--', changelogs[0]), `D  ${changelogs[0]}`);
	git('restore', '--source=HEAD', '--staged', '--worktree', '--', changelogs[0]);
	repo.append(changelogs[0], '\nManual changelog resolution.\n');
	git('add', changelogs[0]);
	failed(bump('--resume-dev'), /Staged changelog differs from the automatic resolution/);
	assert.match(git('show', `:${changelogs[0]}`), /Manual changelog resolution/);
	git('restore', '--source=HEAD', '--staged', '--worktree', '--', changelogs[0]);
	passed(bump('--resume-dev'));
	assert.equal(git('show', 'dev:conflict.txt'), 'release and dev');
	assert.equal(git('rev-parse', 'dev^1'), dev);
	assert.equal(git('rev-parse', 'dev^2'), git('rev-parse', tag));
	assert.equal(git('rev-parse', 'master'), master);
	assert.equal(git('status', '--porcelain'), '');
	assertCleanResources();
}));

test('an ambiguous changelog and a failed supplementary pick leave refs and worktrees clean', () => withRepo(repo => {
	const { git, bump, baseline, write, append, commit, assertCleanResources } = repo;
	git('switch', '-c', 'supplement');
	append('AGENTS.md', '\nSupplying a conflicting patch.\n');
	const supplement = commit('release fix', 'AGENTS.md');
	git('switch', 'dev');
	append('AGENTS.md', '\nDev changes the same lines.\n');
	commit('dev fix', 'AGENTS.md');
	failed(bump('--release-commit', supplement), /could not apply/);
	assertCleanResources();
	const file = changelogs[0];
	const changelog = git('show', `HEAD:${file}`);
	write(file, changelog.replace(/^- (.+)$/m, '- Edited an entry from before the base') + '\n');
	const dev = commit('dev edits a pending changelog entry', file);
	failed(bump('--base', baseline), /edited or removed a pre-base/);
	assert.equal(git('rev-parse', 'dev'), dev);
	assert.equal(git('rev-parse', 'master'), baseline);
	assert.equal(git('tag', '--list', tag), '');
	assert.equal(git('status', '--porcelain'), '');
	assertCleanResources();
}));

test('a failing worktree checkout hook leaves no temporary refs or worktrees', () => withRepo(repo => {
	const { git, bump, baseline, hook, assertCleanResources } = repo;
	hook('post-checkout', 'exit 1');
	failed(bump(), /worktree add/);
	assert.equal(git('rev-parse', 'dev'), baseline);
	assert.equal(git('tag', '--list', tag), '');
	assertCleanResources();
}));

test('release preflight preserves a directory at a generated output path', () => withRepo(repo => {
	const { git, bump, baseline, write, commit, assertCleanResources } = repo;
	git('rm', 'ytblockhandlecomments.js');
	write('ytblockhandlecomments.js/keep.txt', 'tracked source\n');
	const dev = commit('replace generated output with a directory', '.');
	failed(bump('--base', baseline), /must be regular tracked files.*ytblockhandlecomments\.js/);
	assert.equal(git('rev-parse', 'dev'), dev);
	assert.equal(git('show', 'dev:ytblockhandlecomments.js/keep.txt'), 'tracked source');
	assert.equal(git('tag', '--list', tag), '');
	assertCleanResources();
}));
