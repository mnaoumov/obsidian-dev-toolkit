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
  parseCheckPluginArguments,
  runCheckPluginCli
} from './plugin-check-cli.ts';

const { mockAnalyzePluginApiVersion, mockRunScannerCheck, mockValidatePluginRelease, mockValidateProjectBuildScript, mockValidateProjectObsidianLibFloor, mockValidateProjectReleasePagesPermission, mockValidateProjectWorkflowPins } = vi.hoisted(() => ({
  mockAnalyzePluginApiVersion: vi.fn(),
  mockRunScannerCheck: vi.fn(),
  mockValidatePluginRelease: vi.fn(),
  mockValidateProjectBuildScript: vi.fn(),
  mockValidateProjectObsidianLibFloor: vi.fn(),
  mockValidateProjectReleasePagesPermission: vi.fn(),
  mockValidateProjectWorkflowPins: vi.fn()
}));

vi.mock('./plugin-release-checks.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./plugin-release-checks.ts')>()),
  validatePluginRelease: mockValidatePluginRelease
}));

vi.mock('./plugin-scanner-check.ts', () => ({
  runScannerCheck: mockRunScannerCheck
}));

vi.mock('./plugin-api-version-check.ts', () => ({ analyzePluginApiVersion: mockAnalyzePluginApiVersion }));

vi.mock('./obsidian-lib-floor.ts', () => ({ validateProjectObsidianLibFloor: mockValidateProjectObsidianLibFloor }));

vi.mock('./workflow-pins.ts', () => ({ validateProjectWorkflowPins: mockValidateProjectWorkflowPins }));

vi.mock('./plugin-build-script-check.ts', () => ({ validateProjectBuildScript: mockValidateProjectBuildScript }));

vi.mock('./release-pages-permission.ts', () => ({ validateProjectReleasePagesPermission: mockValidateProjectReleasePagesPermission }));

describe('parseCheckPluginArguments', () => {
  it('should leave every option out by default', () => {
    expect(parseCheckPluginArguments([], {})).toEqual({ releaseParams: {}, scannerParams: undefined, shouldCheckApiVersion: false });
  });

  it('should map every flag to its option', () => {
    expect(parseCheckPluginArguments(
      ['--tag=1.0.0', '--dist=out', '--require-assets', '--scanner', '--scanner-version=v1.3.0', '--no-strict', '--repository=jane/tabs'],
      {}
    )).toEqual({
      releaseParams: { distFolder: 'out', repository: 'jane/tabs', shouldRequireAssets: true, tag: '1.0.0' },
      scannerParams: { repository: 'jane/tabs', shouldBeStrict: false, version: 'v1.3.0' },
      shouldCheckApiVersion: false
    });
  });

  it('should take the tag and the repository from a GitHub Actions run', () => {
    expect(parseCheckPluginArguments(['--scanner'], { GITHUB_REF: 'refs/tags/2.0.0', GITHUB_REPOSITORY: 'jane/tabs' })).toEqual({
      releaseParams: { repository: 'jane/tabs', tag: '2.0.0' },
      scannerParams: { repository: 'jane/tabs' },
      shouldCheckApiVersion: false
    });
    expect(parseCheckPluginArguments([], { GITHUB_REF: 'refs/heads/main' })).toEqual({ releaseParams: {}, scannerParams: undefined, shouldCheckApiVersion: false });
  });

  it('should read process.env by default', () => {
    vi.stubEnv('GITHUB_REF', 'refs/tags/3.0.0');
    vi.stubEnv('GITHUB_REPOSITORY', 'jane/tabs');
    try {
      expect(parseCheckPluginArguments([]).releaseParams).toEqual({ repository: 'jane/tabs', tag: '3.0.0' });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('runCheckPluginCli', () => {
  let stdout: string[];
  let stderr: string[];

  beforeEach(() => {
    stdout = [];
    stderr = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      stdout.push(String(chunk));
      return true;
    });
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr.push(String(chunk));
      return true;
    });
    mockValidatePluginRelease.mockReset();
    mockRunScannerCheck.mockReset();
    mockValidateProjectWorkflowPins.mockReset();
    mockValidateProjectWorkflowPins.mockResolvedValue([]);
    mockValidateProjectObsidianLibFloor.mockReset();
    mockValidateProjectObsidianLibFloor.mockResolvedValue([]);
    mockValidateProjectBuildScript.mockReset();
    mockValidateProjectBuildScript.mockResolvedValue([]);
    mockValidateProjectReleasePagesPermission.mockReset();
    mockValidateProjectReleasePagesPermission.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should pass when nothing is found', async () => {
    mockValidatePluginRelease.mockResolvedValue([]);
    expect(await runCheckPluginCli([])).toBe(0);
    expect(stdout.join('')).toBe('Manifest and release checks passed.\n');
    expect(mockRunScannerCheck).not.toHaveBeenCalled();
  });

  it('should pass on warnings and fail on errors', async () => {
    mockValidatePluginRelease.mockResolvedValue([{ level: 'warning', message: 'w', ruleId: 'r' }]);
    expect(await runCheckPluginCli([])).toBe(0);
    expect(stdout.join('')).toBe('warning: w (r)\n');

    mockValidatePluginRelease.mockResolvedValue([{ level: 'error', message: 'e', ruleId: 'r' }]);
    expect(await runCheckPluginCli([])).toBe(1);
  });

  it('should report and fail on a workflow pin finding', async () => {
    mockValidatePluginRelease.mockResolvedValue([]);
    mockValidateProjectWorkflowPins.mockResolvedValue([{ level: 'error', message: 'pin', ruleId: 'workflow-pin-version-mismatch' }]);
    expect(await runCheckPluginCli([])).toBe(1);
    expect(stdout.join('')).toBe('error: pin (workflow-pin-version-mismatch)\n');
  });

  it('should report and fail on an obsidian-lib floor finding', async () => {
    mockValidatePluginRelease.mockResolvedValue([]);
    mockValidateProjectObsidianLibFloor.mockResolvedValue([{ level: 'error', message: 'floor', ruleId: 'obsidian-lib-below-floor' }]);
    expect(await runCheckPluginCli([])).toBe(1);
    expect(stdout.join('')).toBe('error: floor (obsidian-lib-below-floor)\n');
  });

  it('should report a build script warning without failing', async () => {
    mockValidatePluginRelease.mockResolvedValue([]);
    mockValidateProjectBuildScript.mockResolvedValue([{ level: 'warning', message: 'script', ruleId: 'build-script-not-toolkit' }]);
    expect(await runCheckPluginCli([])).toBe(0);
    expect(stdout.join('')).toBe('warning: script (build-script-not-toolkit)\n');
  });

  it('should report a release Pages permission warning without failing', async () => {
    mockValidatePluginRelease.mockResolvedValue([]);
    mockValidateProjectReleasePagesPermission.mockResolvedValue([{ level: 'warning', message: 'pages', ruleId: 'release-pages-permission' }]);
    expect(await runCheckPluginCli([])).toBe(0);
    expect(stdout.join('')).toBe('warning: pages (release-pages-permission)\n');
  });

  it('should run the scanner when asked and fail on its exit code', async () => {
    mockValidatePluginRelease.mockResolvedValue([]);
    mockRunScannerCheck.mockResolvedValue({ exitCode: 0, output: 'clean' });
    expect(await runCheckPluginCli(['--scanner'])).toBe(0);
    expect(stdout.join('')).toContain('clean\n');

    mockRunScannerCheck.mockResolvedValue({ exitCode: 1, output: 'error: x' });
    expect(await runCheckPluginCli(['--scanner'])).toBe(1);
  });

  it('should report the API floor and fail only on an insufficient manifest', async () => {
    mockValidatePluginRelease.mockResolvedValue([]);
    mockAnalyzePluginApiVersion.mockResolvedValue({ apiUsages: ['main.ts:1:1: API'], hasErrors: false, summary: 'API floor: 1.10.0' });
    expect(await runCheckPluginCli(['--api-version'])).toBe(0);
    expect(stdout.join('')).toContain('API floor: 1.10.0\nmain.ts:1:1: API\n');
    mockAnalyzePluginApiVersion.mockResolvedValue({ apiUsages: [], hasErrors: true, summary: 'Raise minAppVersion' });
    expect(await runCheckPluginCli(['--api-version'])).toBe(1);
  });

  it('should print a failure to stderr', async () => {
    mockValidatePluginRelease.mockRejectedValue(new Error('boom'));
    expect(await runCheckPluginCli([])).toBe(1);
    mockValidatePluginRelease.mockRejectedValue('plain');
    expect(await runCheckPluginCli([])).toBe(1);
    expect(stderr).toEqual(['boom\n', 'plain\n']);
  });
});
