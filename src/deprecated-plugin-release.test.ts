// Git's own config key, kept verbatim.
// cspell:words gpgsign

import { exec } from '@mnaoumov/typescript-dev-toolkit/exec';
import { join } from '@mnaoumov/typescript-lib/path';
import {
  copyFile,
  mkdtemp,
  rm
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import {
  DEPRECATED_PLUGIN_FEAT_RELEASE_RULE_ID,
  isNonBreakingFeatCommit,
  readUnreleasedCommitMessages,
  validateDeprecatedPluginRelease,
  validateProjectDeprecatedPluginRelease
} from './deprecated-plugin-release.ts';

const { mockGetRootFolder } = vi.hoisted(() => ({
  mockGetRootFolder: vi.fn<() => null | string>()
}));

vi.mock('@mnaoumov/typescript-dev-toolkit/root', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mnaoumov/typescript-dev-toolkit/root')>()),
  getRootFolder: mockGetRootFolder
}));

const FIXTURES_FOLDER = join(import.meta.dirname, '..', 'test-fixtures', 'deprecated-plugin-release');
const DEPRECATED_DESCRIPTION = 'Deprecated: install Sample Successor instead.';

describe('isNonBreakingFeatCommit', () => {
  it('should accept a plain or scoped feat', () => {
    expect(isNonBreakingFeatCommit('feat: add a command')).toBe(true);
    expect(isNonBreakingFeatCommit('feat(settings): add a toggle\n\nBody.')).toBe(true);
  });

  it('should reject a breaking feat', () => {
    expect(isNonBreakingFeatCommit('feat!: remove every command')).toBe(false);
    expect(isNonBreakingFeatCommit('feat(deprecation)!: remove every command')).toBe(false);
    expect(isNonBreakingFeatCommit('feat: remove every command\n\nBREAKING CHANGE: every command is gone')).toBe(false);
    expect(isNonBreakingFeatCommit('feat: remove every command\n\nBREAKING-CHANGE: every command is gone')).toBe(false);
  });

  it('should reject other types', () => {
    expect(isNonBreakingFeatCommit('fix: keep the notice building')).toBe(false);
    expect(isNonBreakingFeatCommit('chore(deps): update obsidian-lib')).toBe(false);
    expect(isNonBreakingFeatCommit('feature: not a conventional type')).toBe(false);
  });
});

describe('validateDeprecatedPluginRelease', () => {
  it('should pass a plugin that is not deprecated', () => {
    expect(validateDeprecatedPluginRelease('Shows a sample.', ['feat: add a command'])).toEqual([]);
    expect(validateDeprecatedPluginRelease(null, ['feat: add a command'])).toEqual([]);
  });

  it('should pass a deprecated plugin releasing fixes and the trim', () => {
    expect(validateDeprecatedPluginRelease(DEPRECATED_DESCRIPTION, ['fix: keep the notice building', 'chore: tidy', 'feat!: remove every command']))
      .toEqual([]);
  });

  it('should fail a deprecated plugin releasing a feature, naming each feat header', () => {
    const findings = validateDeprecatedPluginRelease(DEPRECATED_DESCRIPTION, [
      'fix: keep the notice building',
      'feat: add a command\n\nBody.',
      'feat(view): add a view'
    ]);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ level: 'error', ruleId: DEPRECATED_PLUGIN_FEAT_RELEASE_RULE_ID });
    expect(findings[0]?.message).toContain('"feat: add a command", "feat(view): add a view"');
    expect(findings[0]?.message).not.toContain('Body.');
  });
});

describe('with a git repository', () => {
  let repoFolder: string;

  beforeEach(async () => {
    repoFolder = await mkdtemp(join(tmpdir(), 'deprecated-plugin-release-'));
    await git('init', '--quiet');
    await git('config', 'user.email', 'test@example.com');
    await git('config', 'user.name', 'Test');
    await git('config', 'commit.gpgsign', 'false');
    await git('config', 'tag.gpgsign', 'false');
  });

  afterEach(async () => {
    await rm(repoFolder, { force: true, recursive: true });
  });

  async function commit(message: string): Promise<void> {
    await git('commit', '--allow-empty', '--quiet', '--no-verify', '-m', message);
  }

  async function git(...gitArguments: string[]): Promise<void> {
    await exec(['git', ...gitArguments], { cwd: repoFolder, isQuiet: true });
  }

  async function useFixture(name: string): Promise<void> {
    await copyFile(join(FIXTURES_FOLDER, name, 'manifest.json'), join(repoFolder, 'manifest.json'));
  }

  describe('readUnreleasedCommitMessages', () => {
    it('should read every commit when no tag is reachable', async () => {
      await commit('feat: first');
      await commit('fix: second');
      expect(await readUnreleasedCommitMessages(repoFolder)).toEqual(['fix: second', 'feat: first']);
    });

    it('should read the first-parent commits since the last tag', async () => {
      await commit('feat: released');
      await git('tag', '1.0.0');
      await commit('chore: after the tag');
      expect(await readUnreleasedCommitMessages(repoFolder)).toEqual(['chore: after the tag']);
    });

    it('should read nothing when HEAD is the tag', async () => {
      await commit('feat: released');
      await git('tag', '1.0.0');
      expect(await readUnreleasedCommitMessages(repoFolder)).toEqual([]);
    });
  });

  describe('validateProjectDeprecatedPluginRelease', () => {
    beforeEach(async () => {
      await commit('feat: released');
      await git('tag', '1.0.0');
    });

    it('should fail a feat commit in a deprecated plugin', async () => {
      await useFixture('deprecated');
      await commit('feat: add a command');
      const findings = await validateProjectDeprecatedPluginRelease({ rootFolder: repoFolder });
      expect(findings.map((finding) => finding.ruleId)).toEqual([DEPRECATED_PLUGIN_FEAT_RELEASE_RULE_ID]);
    });

    it('should pass a fix commit in a deprecated plugin', async () => {
      await useFixture('deprecated');
      await commit('fix: keep the notice building');
      expect(await validateProjectDeprecatedPluginRelease({ rootFolder: repoFolder })).toEqual([]);
    });

    it('should pass the trim in a deprecated plugin', async () => {
      await useFixture('deprecated');
      await commit('feat!: remove every command');
      expect(await validateProjectDeprecatedPluginRelease({ rootFolder: repoFolder })).toEqual([]);
    });

    it('should not read git for a plugin that is not deprecated', async () => {
      await useFixture('not-deprecated');
      const readUnreleased = vi.fn<(rootFolder: string) => Promise<string[]>>();
      expect(await validateProjectDeprecatedPluginRelease({ readUnreleasedCommitMessages: readUnreleased, rootFolder: repoFolder })).toEqual([]);
      expect(readUnreleased).not.toHaveBeenCalled();
    });

    it('should pass a project without a manifest, or with one that is not an object or has no description', async () => {
      expect(await validateProjectDeprecatedPluginRelease({ rootFolder: repoFolder })).toEqual([]);
      for (const content of ['null', '{}']) {
        await exec(['node', '-e', `require('node:fs').writeFileSync('manifest.json', ${JSON.stringify(content)})`], { cwd: repoFolder, isQuiet: true });
        expect(await validateProjectDeprecatedPluginRelease({ rootFolder: repoFolder })).toEqual([]);
      }
    });

    it('should default to the project root', async () => {
      await useFixture('deprecated');
      await commit('feat: add a command');
      mockGetRootFolder.mockReturnValue(repoFolder);
      expect(await validateProjectDeprecatedPluginRelease()).toHaveLength(1);
    });
  });
});
