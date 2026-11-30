import test from 'node:test';
import assert from 'node:assert/strict';
import { assertVersionNotDowngraded, compareVersions, findOtherMasterWorktree, formatReleaseDate, getMasterFastForwardInstructions, parseReleaseArgs, releaseChangelog, releaseFiles, releasePushCommand, removeCompletedTodoItems } from '../scripts/bump-version.ts';

const makeChangelog = (emptyEntry: string) => `# Changelog

## [Unreleased]

### Added

- Added feature
- ${emptyEntry}

### Changed

- ${emptyEntry}

### Deprecated

- ${emptyEntry}

### Removed

- ${emptyEntry}

### Fixed

- Fixed bug

### Security

- ${emptyEntry}

## [0.1.0] - 2026-01-01

### Added

- Initial release
`;

test('release changelog dates use the release operator’s calendar day', () => {
	assert.equal(formatReleaseDate(new Date(2026, 10, 30, 0, 5)), '2026-11-30');
	assert.equal(formatReleaseDate(new Date(2026, 0, 9, 23, 55)), '2026-01-09');
});

test('releaseChangelog resets English Unreleased sections without duplicates', () => {
	const result = releaseChangelog(makeChangelog('None'), 'docs/CHANGELOG.md', '0.2.0', '2026-06-24');
	const unreleased = result.slice(result.indexOf('## [Unreleased]'), result.indexOf('## [0.2.0]'));

	assert.match(unreleased, /### Added\n\n- None\n\n### Changed/);
	assert.doesNotMatch(unreleased, /Added feature/);
	assert.doesNotMatch(unreleased, /- None\n- None/);
	assert.match(result, /## \[0.2.0\] - 2026-06-24\n\n### Added\n\n- Added feature\n\n### Changed/);
	assert.doesNotMatch(result, /\n\n\n## \[0.1.0\]/);
});

test('releaseChangelog resets Korean Unreleased sections with Korean empty text', () => {
	for (const file of ['docs/ko-kr/CHANGELOG.md', 'src/template/docs/ko-kr/CHANGELOG.md', '/repo/docs/ko-kr/CHANGELOG.md', 'docs\\ko-kr\\CHANGELOG.md']) {
		const result = releaseChangelog(makeChangelog('없음'), file, '0.2.0', '2026-06-24');
		const unreleased = result.slice(result.indexOf('## [Unreleased]'), result.indexOf('## [0.2.0]'));

		assert.match(unreleased, /### Added\n\n- 없음\n\n### Changed/);
		assert.doesNotMatch(unreleased, /- None/);
		assert.doesNotMatch(unreleased, /- 없음\n- 없음/);
		assert.match(result, /## \[0.2.0\] - 2026-06-24\n\n### Added\n\n- Added feature\n\n### Changed/);
	}
});

test('release arguments keep master promotion opt-in and allow the npm separator', () => {
	assert.deepEqual(parseReleaseArgs(['1.3.1']), {
		version: '1.3.1', check: false, resumeDevelopment: false, forceVersion: false, fastForwardMaster: false, pushMaster: false
	});
	assert.deepEqual(parseReleaseArgs(['1.3.1', '--', '--check', '--force-version']), {
		version: '1.3.1', check: true, resumeDevelopment: false, forceVersion: true, fastForwardMaster: false, pushMaster: false
	});
	assert.equal(parseReleaseArgs(['1.3.1', '--', '--resume-dev']).resumeDevelopment, true);
	assert.equal(parseReleaseArgs(['1.3.1', '--ff-master']).fastForwardMaster, true);
	assert.equal(parseReleaseArgs(['1.3.1', '--ff-master']).pushMaster, false);
	assert.equal(parseReleaseArgs(['1.3.1', '--push-master']).fastForwardMaster, true);
	assert.equal(parseReleaseArgs(['1.3.1', '--push-master']).pushMaster, true);
	assert.match(getMasterFastForwardInstructions(), /git log --left-right --oneline master\.\.\.dev/);
	assert.doesNotMatch(getMasterFastForwardInstructions(), /rebase/);
});

test('release rejects unknown options, duplicate arguments, and invalid versions', () => {
	assert.throws(() => parseReleaseArgs(['1.3.1', '--chek']), /Unexpected release argument: --chek/);
	assert.throws(() => parseReleaseArgs(['1.3.1', '--check', '1.3.2']), /Unexpected release argument: 1\.3\.2/);
	assert.throws(() => parseReleaseArgs(['1.3.1', '--check', '--check']), /Unexpected release argument: --check/);
	assert.throws(() => parseReleaseArgs(['1.3.01']), /Invalid VERSION/);
	assert.throws(() => parseReleaseArgs(['1.3.1+']), /Invalid VERSION/);
	assert.throws(() => parseReleaseArgs(['1.3.1', '--resume-dev', '--check']), /cannot be combined/);
	assert.throws(() => parseReleaseArgs(['--check']), /Usage:/);
});

test('completed TODO items remove their indented acceptance details', () => {
	const result = removeCompletedTodoItems(`## Done\n\n- [x] Finished item\n\n  - (1) Acceptance detail\n  - (2) Another detail\n\n- [ ] Open item\n\n  - Keep this detail\n`);

	assert.equal(result, `## Done\n\n- [ ] Open item\n\n  - Keep this detail\n`);
});

test('release preflight finds master checked out in another worktree', () => {
	const records = [
		['worktree /repo root', 'HEAD abc', 'branch refs/heads/dev', ''],
		['worktree /linked/master\ncheckout', 'HEAD abc', 'branch refs/heads/master', ''],
		['worktree /detached', 'HEAD abc', 'detached', '']
	].map(record => record.join('\0')).join('\0');
	assert.equal(findOtherMasterWorktree(records, '/repo root'), '/linked/master\ncheckout');
	assert.equal(findOtherMasterWorktree(records, '/linked/master\ncheckout'), null);
});

test('release stages explicit files and publishes all requested refs atomically', () => {
	assert.ok(releaseFiles.includes('VERSION'));
	assert.ok(releaseFiles.includes('src/template/docs/CHANGELOG.md'));
	assert.ok(releaseFiles.includes('docs/CHANGELOG.md'));
	assert.ok(releaseFiles.includes('src/template/docs/ko-kr/CHANGELOG.md'));
	assert.ok(releaseFiles.includes('docs/ko-kr/CHANGELOG.md'));
	assert.ok(!releaseFiles.includes('src/template/docs/ja-jp/CHANGELOG.md'));
	assert.deepEqual(releasePushCommand('v1.5.1', false), [
		'push', '--atomic', 'origin', 'refs/heads/dev', 'refs/tags/v1.5.1'
	]);
	assert.deepEqual(releasePushCommand('v1.5.1', true), [
		'push', '--atomic', 'origin', 'refs/heads/dev', 'refs/tags/v1.5.1', 'refs/heads/master'
	]);
});

test('version downgrade needs explicit force option', () => {
	assert.ok(compareVersions('1.5.1', '1.5.0') > 0);
	assert.equal(compareVersions('1.5.0', '1.5.0+'), 0);
	assert.ok(compareVersions('1.5.1', '1.5.0+') > 0);
	assert.throws(() => assertVersionNotDowngraded('1.4.9', '1.5.0+'), /Version downgrade blocked/);
	assert.ok(compareVersions('1.5.9007199254740993', '1.5.9007199254740992') > 0);
	assert.throws(() => assertVersionNotDowngraded('1.4.9', '1.5.0'), /Version downgrade blocked/);
	assert.doesNotThrow(() => assertVersionNotDowngraded('1.4.9', '1.5.0', true));
});
