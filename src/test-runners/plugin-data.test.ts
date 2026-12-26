import type {
  createSetup,
  VitestGlobalSetup
} from 'obsidian-integration-testing/vitest-global-setup-plugin';
import type { TestProject } from 'vitest/node';

import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import {
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs';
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

import { setup } from './plugin-data-vitest-global-setup.ts';
import { getPluginDataPopulate } from './plugin-data.ts';

const mocks = vi.hoisted(() => ({ createSetup: vi.fn<typeof createSetup>() }));
vi.mock('obsidian-integration-testing/vitest-global-setup-plugin', () => ({ createSetup: mocks.createSetup }));

const DATA = { count: 1 };
const EXPECTED_POPULATE = { '.obsidian/plugins/my-plugin/data.json': '{"count":1}' };

let rootFolder = '';

beforeEach(() => {
  rootFolder = mkdtempSync(join(tmpdir(), 'plugin-data-'));
  writeFileSync(join(rootFolder, 'manifest.json'), '{"id":"my-plugin"}');
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(rootFolder, { force: true, recursive: true });
});

describe('getPluginDataPopulate', () => {
  it('should put the data in the folder the manifest id names', () => {
    expect(getPluginDataPopulate(DATA, { rootFolder })).toEqual(EXPECTED_POPULATE);
  });

  it('should default to the root of the current project', () => {
    writeFileSync(join(rootFolder, 'package.json'), '{}');
    vi.spyOn(process, 'cwd').mockReturnValue(rootFolder);
    expect(getPluginDataPopulate(DATA)).toEqual(EXPECTED_POPULATE);
  });

  it('should refuse a manifest with no id', () => {
    writeFileSync(join(rootFolder, 'manifest.json'), '{}');
    expect(() => getPluginDataPopulate(DATA, { rootFolder })).toThrow('names no plugin id');
  });
});

describe('plugin-data-vitest-global-setup', () => {
  function makeProject(environmentOptions?: object): TestProject {
    return castTo<TestProject>({ config: { environmentOptions, root: rootFolder }, name: 'capture' });
  }

  it('should run the harness setup with the data seeded and return its teardown', async () => {
    const hooks = { setup: vi.fn<VitestGlobalSetup['setup']>(), teardown: vi.fn<VitestGlobalSetup['teardown']>() };
    mocks.createSetup.mockReturnValue(hooks);
    const project = makeProject({ obsidianPluginData: DATA });

    expect(await setup(project)).toBe(hooks.teardown);
    expect(hooks.setup).toHaveBeenCalledExactlyOnceWith(project);
    expect(await mocks.createSetup.mock.calls[0]?.[0]?.populate?.()).toEqual(EXPECTED_POPULATE);
  });

  it('should refuse a project with no data', async () => {
    await expect(setup(makeProject())).rejects.toThrow('withPluginData');
    await expect(setup(makeProject({ obsidianPluginData: null }))).rejects.toThrow('The project capture');
  });
});
