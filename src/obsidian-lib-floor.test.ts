import { join } from '@mnaoumov/typescript-lib/path';
import {
  copyFile,
  mkdir,
  mkdtemp,
  rm,
  writeFile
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
  OBSIDIAN_LIB_FLOOR,
  readObsidianLibVersion,
  validateObsidianLibFloor,
  validateProjectObsidianLibFloor
} from './obsidian-lib-floor.ts';

const { mockGetRootFolder } = vi.hoisted(() => ({
  mockGetRootFolder: vi.fn<() => null | string>()
}));

vi.mock('@mnaoumov/typescript-dev-toolkit/root', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mnaoumov/typescript-dev-toolkit/root')>()),
  getRootFolder: mockGetRootFolder
}));

// The fixture lockfiles are named `fixture-package-lock.json`, so `npm audit` does not take them for projects; a case copies one into a temporary project.
const FIXTURES_FOLDER = join(import.meta.dirname, '..', 'test-fixtures', 'obsidian-lib-floor');

describe('readObsidianLibVersion', () => {
  it('should read the lockfile entry first', () => {
    expect(readObsidianLibVersion({
      packageJson: { version: '13.0.0' },
      packageLockJson: { packages: { 'node_modules/@mnaoumov/obsidian-lib': { version: '13.2.1' } } }
    })).toBe('13.2.1');
  });

  it('should fall back to the installed package.json', () => {
    expect(readObsidianLibVersion({ packageJson: { version: '13.1.0' }, packageLockJson: { packages: {} } })).toBe('13.1.0');
  });

  it('should return null when neither names a version', () => {
    expect(readObsidianLibVersion({ packageJson: { version: 13 }, packageLockJson: null })).toBeNull();
    expect(readObsidianLibVersion({ packageJson: undefined, packageLockJson: undefined })).toBeNull();
  });
});

describe('validateObsidianLibFloor', () => {
  it('should pass when obsidian-lib is not installed', () => {
    expect(validateObsidianLibFloor(null)).toEqual([]);
  });

  it('should pass at and above the floor', () => {
    expect(validateObsidianLibFloor(OBSIDIAN_LIB_FLOOR.version)).toEqual([]);
    expect(validateObsidianLibFloor('14.0.0')).toEqual([]);
  });

  it('should fail below the floor, naming the floor, the version, the reason and the fix', () => {
    const [finding] = validateObsidianLibFloor('13.1.9');
    expect(finding?.level).toBe('error');
    expect(finding?.ruleId).toBe('obsidian-lib-below-floor');
    expect(finding?.message).toContain('@mnaoumov/obsidian-lib 13.1.9');
    expect(finding?.message).toContain(`the floor ${OBSIDIAN_LIB_FLOOR.version}`);
    expect(finding?.message).toContain(OBSIDIAN_LIB_FLOOR.reason);
    expect(finding?.message).toContain('npm update @mnaoumov/obsidian-lib');
  });

  it('should fail a pre-release of the floor', () => {
    expect(validateObsidianLibFloor('13.2.0-beta.1', { reason: 'r', version: '13.2.0' })).toHaveLength(1);
  });

  it('should warn on a version it cannot compare', () => {
    expect(validateObsidianLibFloor('file:../obsidian-lib')).toEqual([expect.objectContaining({ level: 'warning', ruleId: 'obsidian-lib-version-invalid' })]);
  });
});

describe('validateProjectObsidianLibFloor', () => {
  let temporaryFolder: string;

  beforeEach(async () => {
    temporaryFolder = await mkdtemp(join(tmpdir(), 'obsidian-lib-floor-'));
  });

  afterEach(async () => {
    await rm(temporaryFolder, { force: true, recursive: true });
  });

  async function useFixture(name: string): Promise<void> {
    await copyFile(join(FIXTURES_FOLDER, name, 'fixture-package-lock.json'), join(temporaryFolder, 'package-lock.json'));
  }

  it('should fail the fixture whose lock holds 13.1.x', async () => {
    await useFixture('failing');
    const findings = await validateProjectObsidianLibFloor({ rootFolder: temporaryFolder });
    expect(findings).toEqual([expect.objectContaining({ level: 'error', ruleId: 'obsidian-lib-below-floor' })]);
  });

  it('should pass the fixture whose lock holds 13.2.0', async () => {
    await useFixture('passing');
    expect(await validateProjectObsidianLibFloor({ rootFolder: temporaryFolder })).toEqual([]);
  });

  it('should read node_modules when there is no lockfile, from the project root by default', async () => {
    const packageFolder = join(temporaryFolder, 'node_modules', '@mnaoumov', 'obsidian-lib');
    await mkdir(packageFolder, { recursive: true });
    await writeFile(join(packageFolder, 'package.json'), JSON.stringify({ version: '12.0.0' }));
    mockGetRootFolder.mockReturnValue(temporaryFolder);
    expect(await validateProjectObsidianLibFloor()).toHaveLength(1);
  });

  it('should pass a project without obsidian-lib', async () => {
    expect(await validateProjectObsidianLibFloor({ rootFolder: temporaryFolder })).toEqual([]);
  });

  it('should throw when there is no project root', async () => {
    mockGetRootFolder.mockReturnValue(null);
    await expect(validateProjectObsidianLibFloor()).rejects.toThrow('Could not find the project root');
  });
});
