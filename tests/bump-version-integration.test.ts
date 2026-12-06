import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const project = process.cwd();

const command = (cwd: string, executable: string, args: string[]): string => execFileSync(executable, args, {
	cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']
}).trim();

test('a historical release excludes later dev changes and preserves its history', () => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ytcb-release-test-'));
	const repository = path.join(directory, 'repo');
	const origin = path.join(directory, 'origin.git');
	try {
		fs.mkdirSync(repository);
		const files = command(project, 'git', ['ls-files', '-z']).split('\0').filter(Boolean);
		for (const file of files) {
			const destination = path.join(repository, file);
			fs.mkdirSync(path.dirname(destination), { recursive: true });
			fs.copyFileSync(path.join(project, file), destination);
		}
		fs.symlinkSync(path.join(project, 'node_modules'), path.join(repository, 'node_modules'), 'dir');
		command(repository, 'git', ['init', '-b', 'dev']);
		fs.appendFileSync(path.join(repository, '.git/info/exclude'), '\nnode_modules\n');
		command(repository, 'git', ['config', 'user.name', 'Release Test']);
		command(repository, 'git', ['config', 'user.email', 'release-test@example.invalid']);
		command(repository, 'git', ['add', '.']);
		command(repository, 'git', ['commit', '-m', 'baseline']);
		const baseline = command(repository, 'git', ['rev-parse', 'HEAD']);
		fs.appendFileSync(path.join(repository, 'src/14-bootstrap.ts'), '\nconsole.log("AFTER_BASE_ONLY");\n');
		for (const file of ['src/template/docs/CHANGELOG.md', 'src/template/docs/ko-kr/CHANGELOG.md']) {
			const changelog = path.join(repository, file);
			fs.writeFileSync(changelog, fs.readFileSync(changelog, 'utf8').replace('### Added\n', '### Added\n\n- AFTER_BASE_CHANGELOG\n'));
		}
		command(repository, 'npm', ['run', 'build']);
		command(repository, 'git', ['add', '.']);
		command(repository, 'git', ['commit', '-m', 'later change']);
		const later = command(repository, 'git', ['rev-parse', 'HEAD']);
		command(directory, 'git', ['init', '--bare', origin]);
		command(repository, 'git', ['remote', 'add', 'origin', origin]);
		command(repository, 'git', ['push', '-u', 'origin', 'dev']);

		const invalid = spawnSync('npm', ['run', 'bump:version', '--', '1.7.0', '--base', '0'.repeat(40)], {
			cwd: repository, encoding: 'utf8', timeout: 120_000
		});
		assert.notEqual(invalid.status, 0);
		assert.equal(command(repository, 'git', ['rev-parse', 'dev']), later);
		assert.equal(command(repository, 'git', ['tag', '--list', 'v1.7.0']), '');
		assert.equal(command(repository, 'git', ['status', '--porcelain']), '');

		const hook = path.join(repository, '.git/hooks/pre-commit');
		fs.writeFileSync(hook, '#!/bin/sh\nif git rev-parse --verify MERGE_HEAD >/dev/null 2>&1; then exit 1; fi\n');
		fs.chmodSync(hook, 0o755);
		const failed = spawnSync('npm', ['run', 'bump:version', '--', '1.7.0', '--base', baseline], {
			cwd: repository, encoding: 'utf8', timeout: 120_000
		});
		assert.notEqual(failed.status, 0);
		assert.match(failed.stderr, /dev integration failed[\s\S]*git merge --abort[\s\S]*git tag -d v1\.7\.0/);
		assert.equal(command(repository, 'git', ['rev-parse', 'dev']), later);
		assert.equal(command(repository, 'git', ['rev-parse', 'v1.7.0^']), baseline);
		assert.equal(command(repository, 'git', ['rev-parse', 'MERGE_HEAD']), command(repository, 'git', ['rev-parse', 'v1.7.0']));
		assert.match(fs.readFileSync(path.join(repository, 'src/14-bootstrap.ts'), 'utf8'), /AFTER_BASE_ONLY/);
		command(repository, 'git', ['merge', '--abort']);
		command(repository, 'git', ['tag', '-d', 'v1.7.0']);
		fs.rmSync(hook);
		assert.equal(command(repository, 'git', ['rev-parse', 'dev']), later);
		assert.equal(command(repository, 'git', ['status', '--porcelain']), '');

		const result = spawnSync('npm', ['run', 'bump:version', '--', '1.7.0', '--base', baseline], {
			cwd: repository, encoding: 'utf8', timeout: 120_000
		});
		assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
		assert.equal(command(repository, 'git', ['rev-parse', 'v1.7.0^']), baseline);
		assert.doesNotMatch(command(repository, 'git', ['show', 'v1.7.0:src/14-bootstrap.ts']), /AFTER_BASE_ONLY/);
		assert.doesNotMatch(command(repository, 'git', ['show', 'v1.7.0:ytblockhandlecomments.js']), /AFTER_BASE_ONLY/);
		for (const file of ['src/template/docs/CHANGELOG.md', 'src/template/docs/ko-kr/CHANGELOG.md']) {
			assert.doesNotMatch(command(repository, 'git', ['show', `v1.7.0:${file}`]), /AFTER_BASE_CHANGELOG/);
			assert.match(command(repository, 'git', ['show', `dev:${file}`]), /## \[Unreleased\][\s\S]*AFTER_BASE_CHANGELOG[\s\S]*## \[1\.7\.0\]/);
		}
		assert.match(command(repository, 'git', ['show', 'dev:src/14-bootstrap.ts']), /AFTER_BASE_ONLY/);
		assert.match(command(repository, 'git', ['show', 'dev:ytblockhandlecomments.js']), /AFTER_BASE_ONLY/);
		command(repository, 'git', ['merge-base', '--is-ancestor', later, 'dev']);
		assert.equal(command(repository, 'git', ['show', 'dev:VERSION']), '1.7.0+');
		assert.equal(command(repository, 'git', ['status', '--porcelain']), '');
	} finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});
