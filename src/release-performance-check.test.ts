import type { PackageJson } from '@mnaoumov/typescript-dev-toolkit/npm';
import type { ResolvePathFromRootSafeParams } from '@mnaoumov/typescript-dev-toolkit/root';
import type { MockInstance } from 'vitest';

import process from 'node:process';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import {
  DESKTOP_PERFORMANCE_SCRIPT_NAME,
  isCiEnvironment,
  planDesktopPerformanceRun,
  runDesktopPerformanceBeforeRelease
} from './release-performance-check.ts';

const {
  mockExec,
  mockExistsSync,
  mockReaddir,
  mockReadPackageJson,
  mockResolveObsidianExecutable
} = vi.hoisted(() => ({
  mockExec: vi.fn<(command: string[]) => Promise<string>>(),
  mockExistsSync: vi.fn<(path: string) => boolean>(),
  mockReaddir: vi.fn<(path: string, options: ReaddirOptions) => Promise<string[]>>(),
  mockReadPackageJson: vi.fn<() => Promise<PackageJson>>(),
  mockResolveObsidianExecutable: vi.fn<() => Promise<string>>()
}));

vi.mock('@mnaoumov/typescript-dev-toolkit/exec', () => ({ exec: mockExec }));
vi.mock('@mnaoumov/typescript-dev-toolkit/npm', () => ({ readPackageJson: mockReadPackageJson }));
vi.mock('@mnaoumov/typescript-dev-toolkit/root', () => ({
  resolvePathFromRootSafe: ({ path }: ResolvePathFromRootSafeParams): string => `/repo/${path}`
}));
vi.mock('node:fs', () => ({ existsSync: mockExistsSync }));
vi.mock('node:fs/promises', () => ({ readdir: mockReaddir }));
vi.mock('./obsidian-debug-launcher.ts', () => ({ resolveObsidianExecutable: mockResolveObsidianExecutable }));

interface ReaddirOptions {
  readonly recursive: boolean;
}

const OBSIDIAN_PATH = String.raw`C:\Obsidian\Obsidian.exe`;

const LOCAL_FACTS = {
  env: {},
  hasScript: true,
  hasSuites: true,
  obsidianExecutablePath: OBSIDIAN_PATH
};

describe('isCiEnvironment', () => {
  it('should read GITHUB_ACTIONS and CI', () => {
    expect(isCiEnvironment({ GITHUB_ACTIONS: 'true' })).toBe(true);
    expect(isCiEnvironment({ CI: 'true' })).toBe(true);
    expect(isCiEnvironment({ CI: '1' })).toBe(true);
    expect(isCiEnvironment({ CI: 'FALSE' })).toBe(false);
    expect(isCiEnvironment({ CI: '0' })).toBe(false);
    expect(isCiEnvironment({ CI: '' })).toBe(false);
    expect(isCiEnvironment({})).toBe(false);
  });
});

describe('planDesktopPerformanceRun', () => {
  it('should run on a local machine with a desktop Obsidian and suites', () => {
    expect(planDesktopPerformanceRun(LOCAL_FACTS)).toEqual({ kind: 'run' });
  });

  it('should skip on CI', () => {
    expect(planDesktopPerformanceRun({ ...LOCAL_FACTS, env: { CI: 'true' } })).toEqual({
      kind: 'skip',
      reason: 'Skipping the desktop performance suites: running on CI, which has no desktop Obsidian.'
    });
  });

  it('should skip without a desktop Obsidian', () => {
    expect(planDesktopPerformanceRun({ ...LOCAL_FACTS, obsidianExecutablePath: null })).toEqual({
      kind: 'skip',
      reason: 'Skipping the desktop performance suites: no desktop Obsidian was found on this machine.'
    });
  });

  it('should skip without the script or without suites', () => {
    expect(planDesktopPerformanceRun({ ...LOCAL_FACTS, hasScript: false })).toMatchObject({ kind: 'skip', reason: expect.stringContaining('no `test:integration:desktop:performance` script') as unknown });
    expect(planDesktopPerformanceRun({ ...LOCAL_FACTS, hasSuites: false })).toMatchObject({ kind: 'skip', reason: expect.stringContaining('no `*.desktop-performance.integration.test.ts` file') as unknown });
  });
});

describe('runDesktopPerformanceBeforeRelease', () => {
  let stdoutWrite: MockInstance<typeof process.stdout.write>;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('CI', '');
    vi.stubEnv('GITHUB_ACTIONS', '');
    stdoutWrite = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    mockReadPackageJson.mockResolvedValue({ scripts: { [DESKTOP_PERFORMANCE_SCRIPT_NAME]: 'node scripts/test-integration-desktop-performance.ts' } });
    mockExistsSync.mockReturnValue(true);
    mockReaddir.mockResolvedValue(['main.ts', 'speed-budget.desktop-performance.integration.test.ts']);
    mockResolveObsidianExecutable.mockResolvedValue(OBSIDIAN_PATH);
    mockExec.mockResolvedValue('');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    stdoutWrite.mockRestore();
  });

  it('should run the script when a desktop Obsidian is present', async () => {
    await runDesktopPerformanceBeforeRelease();
    expect(mockReaddir).toHaveBeenCalledWith('/repo/src', { recursive: true });
    expect(mockExec).toHaveBeenCalledWith(['npm', 'run', DESKTOP_PERFORMANCE_SCRIPT_NAME]);
  });

  it('should refuse the release when the script fails', async () => {
    mockExec.mockRejectedValue(new Error('exit 1'));
    await expect(runDesktopPerformanceBeforeRelease()).rejects.toThrow(
      'The desktop performance suites failed before the release. Fix the budget they report, or pass --no-performance-tests to release anyway.'
    );
  });

  it('should skip on CI without looking at the project', async () => {
    vi.stubEnv('GITHUB_ACTIONS', 'true');
    await runDesktopPerformanceBeforeRelease();
    expect(stdoutWrite).toHaveBeenCalledWith('Skipping the desktop performance suites: running on CI, which has no desktop Obsidian.\n');
    expect(mockReadPackageJson).not.toHaveBeenCalled();
    expect(mockResolveObsidianExecutable).not.toHaveBeenCalled();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('should skip where no desktop Obsidian is found', async () => {
    mockResolveObsidianExecutable.mockRejectedValue(new Error('Obsidian was not found'));
    await runDesktopPerformanceBeforeRelease();
    expect(stdoutWrite).toHaveBeenCalledWith('Skipping the desktop performance suites: no desktop Obsidian was found on this machine.\n');
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('should skip without the script, without src/ or without a suite, never looking for Obsidian', async () => {
    mockReadPackageJson.mockResolvedValue({});
    await runDesktopPerformanceBeforeRelease();
    expect(mockReaddir).not.toHaveBeenCalled();

    mockReadPackageJson.mockResolvedValue({ scripts: { [DESKTOP_PERFORMANCE_SCRIPT_NAME]: 'x' } });
    mockExistsSync.mockReturnValue(false);
    await runDesktopPerformanceBeforeRelease();
    expect(mockReaddir).not.toHaveBeenCalled();

    mockExistsSync.mockReturnValue(true);
    mockReaddir.mockResolvedValue(['main.ts']);
    await runDesktopPerformanceBeforeRelease();

    expect(mockResolveObsidianExecutable).not.toHaveBeenCalled();
    expect(mockExec).not.toHaveBeenCalled();
  });
});
