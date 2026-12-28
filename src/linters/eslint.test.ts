import type { LintOptions } from '@mnaoumov/typescript-dev-toolkit/linters/eslint';

import { assertEnvExample } from '@mnaoumov/typescript-dev-toolkit/env-example';
import { exec } from '@mnaoumov/typescript-dev-toolkit/exec';
import {
  cp,
  mkdtemp,
  rm,
  writeFile
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { lint } from './eslint.ts';

const { mockGeneric, mockGetRootFolder } = vi.hoisted(() => ({
  mockGeneric: vi.fn<(options?: LintOptions) => Promise<void>>(),
  mockGetRootFolder: vi.fn<() => null | string>()
}));

vi.mock('@mnaoumov/typescript-dev-toolkit/linters/eslint', () => ({
  lint: mockGeneric
}));

vi.mock('@mnaoumov/typescript-dev-toolkit/root', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mnaoumov/typescript-dev-toolkit/root')>()),
  getRootFolder: mockGetRootFolder
}));

vi.mock('../templates.ts', () => ({
  getTemplateFilePath: (name: string): string => `/pkg/dist/templates/${name}`
}));

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', 'test-fixtures', 'plugin-env-example');
const PLUGIN_ENV_EXAMPLE = {
  additionalKeys: { OBSIDIAN_CONFIG_FOLDER: 'read by the development build' },
  ignoredPaths: ['**/.obsidian/**']
};

beforeEach(() => {
  mockGeneric.mockReset();
  mockGetRootFolder.mockReturnValue(null);
});

describe('lint', () => {
  it('should hand the generic runner this package\'s eslint.config.mts template as the default', async () => {
    await lint({ paths: ['a'] });
    expect(mockGeneric).toHaveBeenCalledWith({ defaultConfigFilePath: '/pkg/dist/templates/eslint.config.mts', paths: ['a'] });
  });

  it('should let the caller override the default', async () => {
    await lint({ defaultConfigFilePath: '/custom' });
    expect(mockGeneric).toHaveBeenCalledWith({ defaultConfigFilePath: '/custom' });
  });

  it('should run with no options', async () => {
    await lint();
    expect(mockGeneric).toHaveBeenCalledWith({ defaultConfigFilePath: '/pkg/dist/templates/eslint.config.mts' });
  });

  it('should pass a caller\'s envExample unchanged in a project that is no plugin', async () => {
    mockGetRootFolder.mockReturnValue(FIXTURES_FOLDER);
    const envExample = { additionalKeys: { MY_KEY: 'read by my tool' } };
    await lint({ envExample });
    expect(mockGeneric).toHaveBeenCalledWith({ defaultConfigFilePath: '/pkg/dist/templates/eslint.config.mts', envExample });
  });

  it('should ask a plugin for the key the development build reads', async () => {
    mockGetRootFolder.mockReturnValue(join(FIXTURES_FOLDER, 'passing'));
    await lint();
    expect(mockGeneric).toHaveBeenCalledWith({ defaultConfigFilePath: '/pkg/dist/templates/eslint.config.mts', envExample: PLUGIN_ENV_EXAMPLE });
  });

  it('should merge a plugin\'s own envExample with that key', async () => {
    mockGetRootFolder.mockReturnValue(join(FIXTURES_FOLDER, 'passing'));
    await lint({ envExample: { additionalKeys: { MY_KEY: 'read by my tool' }, ignoredPaths: ['vendor/**'] } });
    expect(mockGeneric).toHaveBeenCalledWith({
      defaultConfigFilePath: '/pkg/dist/templates/eslint.config.mts',
      envExample: {
        additionalKeys: { ...PLUGIN_ENV_EXAMPLE.additionalKeys, MY_KEY: 'read by my tool' },
        ignoredPaths: [...PLUGIN_ENV_EXAMPLE.ignoredPaths, 'vendor/**']
      }
    });
  });
});

describe('the .env.example check on a fixture plugin', () => {
  let repoFolder: string;

  beforeEach(async () => {
    repoFolder = await mkdtemp(join(tmpdir(), 'plugin-env-example-'));
    mockGetRootFolder.mockReturnValue(repoFolder);
    // The generic runner hands `envExample` to this check once `ESLint` has passed.
    mockGeneric.mockImplementation(async (options) => {
      await assertEnvExample({ cwd: repoFolder, ...options?.envExample });
    });
  });

  afterEach(async () => {
    await rm(repoFolder, { force: true, recursive: true });
  });

  it('should fail a plugin whose .env.example misses OBSIDIAN_CONFIG_FOLDER', async () => {
    await useFixture('failing');
    await expect(lint()).rejects.toThrow('`.env.example` does not name `OBSIDIAN_CONFIG_FOLDER` (read by the development build).');
  });

  it('should pass a plugin whose .env.example names it, whatever a plugin in its vault reads', async () => {
    await useFixture('passing');
    await expect(lint()).resolves.toBeUndefined();
  });

  async function git(...gitArguments: string[]): Promise<void> {
    await exec(['git', ...gitArguments], { cwd: repoFolder, isQuiet: true });
  }

  async function useFixture(name: string): Promise<void> {
    await cp(join(FIXTURES_FOLDER, name), repoFolder, { recursive: true });
    await writeFile(join(repoFolder, 'package.json'), '{}\n');
    await writeFile(join(repoFolder, '.gitignore'), '.env\n');
    await git('init', '--quiet');
    await git('add', '--all', '--force');
  }
});
