/**
 * @file
 *
 * Runs a fixture project with the plugin `Vitest` configuration twice, the second time with the timings of the first at
 * hand, and checks that the serial project keeps the order a fresh checkout gets.
 */

import type { Reporter } from 'vitest/node';

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
  basename,
  dirname,
  join
} from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  afterAll,
  beforeAll,
  expect,
  it
} from 'vitest';
import {
  BaseSequencer,
  createVitest
} from 'vitest/node';

import { defineObsidianPluginVitestConfig } from './vitest-config.ts';

interface FixtureFile {
  readonly durationInMilliseconds: number;
  readonly name: string;
  readonly size: number;
}

// In the expected order: the largest first, and the two of one size by path. The smallest file is by far the slowest,
// so an order by duration would put it first.
const FIXTURE_FILES: readonly FixtureFile[] = [
  { durationInMilliseconds: 100, name: 'large', size: 3000 },
  { durationInMilliseconds: 100, name: 'medium-a', size: 2000 },
  { durationInMilliseconds: 100, name: 'medium-b', size: 2000 },
  { durationInMilliseconds: 600, name: 'small', size: 1000 }
];
const FIXTURE_FILE_SUFFIX = '.no-app.integration.test.ts';
const EXPECTED_ORDER = FIXTURE_FILES.map((file) => file.name);

class CustomSequencer extends BaseSequencer {}

let fixtureFolder = '';

beforeAll(() => {
  fixtureFolder = mkdtempSync(join(tmpdir(), 'obsidian-vitest-order-'));
  const repoFolder = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  // A real folder holding a link, so the cache `vitest` writes under it is the fixture's own.
  mkdirSync(join(fixtureFolder, 'node_modules'));
  symlinkSync(join(repoFolder, 'node_modules', 'vitest'), join(fixtureFolder, 'node_modules', 'vitest'), 'junction');
  mkdirSync(join(fixtureFolder, 'src'));
  for (const { durationInMilliseconds, name, size } of FIXTURE_FILES) {
    const code = `import { it } from 'vitest';
it('takes its time', async () => {
  await new Promise((resolve) => { setTimeout(resolve, ${String(durationInMilliseconds)}); });
});
//`;
    writeFileSync(join(fixtureFolder, 'src', `${name}${FIXTURE_FILE_SUFFIX}`), code.padEnd(size, 'x'));
  }
});

afterAll(() => {
  // Remove the junction before the fixture directory so cleanup cannot traverse the repository's dependencies.
  unlinkSync(join(fixtureFolder, 'node_modules', 'vitest'));
  rmSync(fixtureFolder, { force: true, recursive: true });
});

it('should run the files of a serial project in the order of a fresh checkout, whatever the last run measured', async () => {
  expect(await runFixture()).toEqual(EXPECTED_ORDER);
  // Without the timings on disk the second run would prove nothing.
  expect(hasTimings()).toBe(true);
  expect(await runFixture()).toEqual(EXPECTED_ORDER);
});

it('should leave a sequencer the caller picked alone', async () => {
  const vitest = await createFixtureVitest([], CustomSequencer);
  try {
    expect(vitest.config.sequence.sequencer).toBe(CustomSequencer);
  } finally {
    await vitest.close();
  }
});

async function createFixtureVitest(reporters: Reporter[], sequencer?: typeof CustomSequencer): ReturnType<typeof createVitest> {
  return await createVitest({
    config: false,
    project: ['integration-tests:no-app'],
    reporters,
    root: fixtureFolder,
    ...(sequencer && { sequence: { sequencer } }),
    watch: false
  }, defineObsidianPluginVitestConfig());
}

function hasTimings(): boolean {
  const cacheFolder = join(fixtureFolder, 'node_modules', '.vite');
  return existsSync(cacheFolder) && readdirSync(cacheFolder, { recursive: true }).some((path) => basename(String(path)) === 'results.json');
}

async function runFixture(): Promise<string[]> {
  const order: string[] = [];
  const vitest = await createFixtureVitest([{
    onTestModuleStart(testModule): void {
      order.push(basename(testModule.moduleId, FIXTURE_FILE_SUFFIX));
    }
  }]);
  try {
    await vitest.start();
  } finally {
    await vitest.close();
  }
  return order;
}
