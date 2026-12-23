import {
  copyFile,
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
  it
} from 'vitest';

import type { AssertReleaseFilesWithinSizeLimitParams } from './obsidian-plugin-release-file-size.ts';

import {
  assertReleaseFilesWithinSizeLimit,
  OBSIDIAN_SYNC_STANDARD_FILE_SIZE_LIMIT_IN_BYTES
} from './obsidian-plugin-release-file-size.ts';

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', 'test-fixtures', 'release-file-size');
const FIXTURE_SIZE_LIMIT_IN_BYTES = 2048;

describe('assertReleaseFilesWithinSizeLimit', () => {
  let distFolder: string;
  let mainJsPath: string;

  beforeEach(async () => {
    distFolder = await mkdtemp(join(tmpdir(), 'release-file-size-'));
    mainJsPath = join(distFolder, 'main.js');
  });

  afterEach(async () => {
    await rm(distFolder, { force: true, recursive: true });
  });

  async function copyFixture(kind: 'failing' | 'passing', fileNames: readonly string[] = ['main.js', 'styles.css']): Promise<void> {
    for (const fileName of fileNames) {
      await copyFile(join(FIXTURES_FOLDER, kind, `fixture-${fileName}`), join(distFolder, fileName));
    }
  }

  function check(overrides: Partial<AssertReleaseFilesWithinSizeLimitParams> = {}): Promise<void> {
    return assertReleaseFilesWithinSizeLimit({
      distFolder,
      isProductionBuild: true,
      mainJsPath,
      releaseFileSizeLimitInBytes: FIXTURE_SIZE_LIMIT_IN_BYTES,
      ...overrides
    });
  }

  it('passes files under the limit', async () => {
    await copyFixture('passing');
    await expect(check()).resolves.toBeUndefined();
  });

  it('fails naming every file over the limit, its size and the way out', async () => {
    await copyFixture('failing');
    const message = await check().then(() => '').catch((error: unknown) => String(error));

    expect(message).toContain(`\`${mainJsPath}\`: 3,421 bytes`);
    expect(message).toContain('styles.css`: 2,272 bytes');
    expect(message).toContain('larger than 2,048 bytes (0.00 MB)');
    expect(message).toContain('Obsidian Sync Standard');
    expect(message).toContain('minifyIdentifiers: true');
    expect(message).toContain('releaseFileSizeLimitInBytes: false');
  });

  it('fails on an oversized `main.js` when the build wrote no `styles.css`', async () => {
    await copyFixture('failing', ['main.js']);
    await expect(check()).rejects.toThrow(/main\.js`: 3,421 bytes/u);
  });

  it('counts the limit as the community directory does: 5 × 1024 × 1024 bytes, a file of exactly that size passing', async () => {
    expect(OBSIDIAN_SYNC_STANDARD_FILE_SIZE_LIMIT_IN_BYTES).toBe(5_242_880);
    await writeFile(mainJsPath, Buffer.alloc(OBSIDIAN_SYNC_STANDARD_FILE_SIZE_LIMIT_IN_BYTES));
    await expect(check({ releaseFileSizeLimitInBytes: OBSIDIAN_SYNC_STANDARD_FILE_SIZE_LIMIT_IN_BYTES })).resolves.toBeUndefined();
    await writeFile(mainJsPath, Buffer.alloc(OBSIDIAN_SYNC_STANDARD_FILE_SIZE_LIMIT_IN_BYTES + 1));
    await expect(check({ releaseFileSizeLimitInBytes: OBSIDIAN_SYNC_STANDARD_FILE_SIZE_LIMIT_IN_BYTES })).rejects.toThrow(/5,242,881 bytes \(5\.00 MB\)/u);
  });

  it('skips a development build, a turned-off check and a build that wrote nothing', async () => {
    await expect(check()).resolves.toBeUndefined();
    await copyFixture('failing');
    await expect(check({ isProductionBuild: false })).resolves.toBeUndefined();
    await expect(check({ releaseFileSizeLimitInBytes: false })).resolves.toBeUndefined();
  });
});
