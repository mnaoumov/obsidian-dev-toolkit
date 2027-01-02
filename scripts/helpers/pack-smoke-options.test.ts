// The pack smoke installs the package from the registry, so only CI runs it, after the gate. This finds in the gate what
// its two lists miss: a module that needs an optional peer, and a bin with no `--help`. It loads the sources in a process
// where the optional peers are missing (`pack-smoke-source-hooks.ts`), so it needs neither an install nor a build.

import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import {
  mkdtemp,
  readFile,
  rm
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {
  join,
  posix,
  resolve
} from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it
} from 'vitest';

import { PACK_SMOKE_OPTIONS } from './pack-smoke-options.ts';

interface PackageJson {
  readonly bin: Readonly<Record<string, string>>;
}

interface RunResult {
  readonly output: string;
  readonly status: null | number;
  readonly stdout: string;
}

const ROOT = resolve(import.meta.dirname, '..', '..');
// Loading every module takes about 6 s on an idle machine, and many times that under a loaded bulk run.
const TIMEOUT_IN_MILLISECONDS = 180_000;

const packageJson = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf-8')) as PackageJson;

describe('PACK_SMOKE_OPTIONS', () => {
  let emptyFolder = '';

  beforeAll(async () => {
    emptyFolder = await mkdtemp(join(tmpdir(), 'pack-smoke-options-'));
  });

  afterAll(async () => {
    await rm(emptyFolder, { force: true, recursive: true });
  });

  function runWithoutOptionalPeers(scriptPath: string, $arguments: readonly string[]): RunResult {
    const hooksUrl = pathToFileURL(join(import.meta.dirname, 'pack-smoke-source-hooks.ts')).href;
    const result = spawnSync(process.execPath, ['--import', hooksUrl, scriptPath, ...$arguments], {
      cwd: emptyFolder,
      encoding: 'utf-8',
      timeout: TIMEOUT_IN_MILLISECONDS
    });
    return { output: result.stdout + result.stderr, status: result.status, stdout: result.stdout };
  }

  it('should list in peerBoundModules exactly the modules that do not load without an optional peer', () => {
    const modulePaths = globSync('src/**/*.ts', { cwd: ROOT })
      .map((path) => path.replaceAll('\\', '/'))
      .filter((path) => !path.endsWith('.d.ts') && !path.endsWith('.test.ts'));
    const result = runWithoutOptionalPeers(join(import.meta.dirname, 'pack-smoke-source-probe.ts'), modulePaths.map((path) => join(ROOT, path)));
    expect(result.status, result.output).toBe(0);
    const failures = JSON.parse(result.stdout.trimEnd().split('\n').at(-1) ?? '') as Record<string, string>;

    const unlisted: string[] = [];
    const usedPatterns = new Set<string>();
    for (const modulePath of modulePaths) {
      const message = failures[join(ROOT, modulePath)];
      if (message === undefined) {
        continue;
      }

      const subpath = modulePath.replace(/^src\//u, '').replace(/\.ts$/u, '');
      const subpaths = [subpath, posix.basename(subpath) === 'index' ? posix.dirname(subpath) : subpath];
      const patterns = PACK_SMOKE_OPTIONS.peerBoundModules.filter((pattern) => subpaths.some((candidate) => posix.matchesGlob(candidate, pattern)));
      if (patterns.length === 0 || !message.endsWith(', an optional peer')) {
        unlisted.push(`${subpath}: ${message}`);
        continue;
      }

      for (const pattern of patterns) {
        usedPatterns.add(pattern);
      }
    }

    expect(unlisted, 'These modules do not load. If its optional peer is the whole job of a module, add it to peerBoundModules').toEqual([]);
    expect(PACK_SMOKE_OPTIONS.peerBoundModules.filter((pattern) => !usedPatterns.has(pattern)), 'These load without any optional peer').toEqual([]);
  }, TIMEOUT_IN_MILLISECONDS);

  it('should name only declared bins', () => {
    expect(Object.keys(packageJson.bin)).toEqual(expect.arrayContaining(PACK_SMOKE_OPTIONS.bins.map((bin) => bin.name)));
  });

  it.each(Object.entries(packageJson.bin))('should know how the bin %s runs', (name, path) => {
    const check = PACK_SMOKE_OPTIONS.bins.find((bin) => bin.name === name);
    const result = runWithoutOptionalPeers(join(ROOT, path), check?.arguments ?? ['--help']);
    // A bin that fails to load exits 1 too, which is what a bin with no --help is expected to do.
    expect(result.output).not.toMatch(/Cannot find (?:module|package)/u);
    expect(result.status, `A bin with no --help goes to BINS_WITHOUT_HELP\n${result.output}`).toBe(check?.expectedExitCode ?? 0);
  }, TIMEOUT_IN_MILLISECONDS);
});
