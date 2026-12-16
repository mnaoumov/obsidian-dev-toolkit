import { join } from '@mnaoumov/typescript-lib/path';
import {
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

import type { WorkflowFile } from './workflow-pins.ts';

import {
  validateProjectReleasePagesPermission,
  validateReleasePagesPermission
} from './release-pages-permission.ts';

const { mockGetRootFolder } = vi.hoisted(() => ({
  mockGetRootFolder: vi.fn<() => null | string>()
}));

vi.mock('@mnaoumov/typescript-dev-toolkit/root', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mnaoumov/typescript-dev-toolkit/root')>()),
  getRootFolder: mockGetRootFolder
}));

const PAGES: WorkflowFile = { path: '.github/workflows/build-pages.yml', text: 'name: Build GitHub Pages\non:\n  workflow_dispatch:\n' };

function release(permissions: string, jobExtra = ''): WorkflowFile {
  return {
    path: '.github/workflows/release.yml',
    text: [
      'name: Release',
      'on:',
      '  workflow_dispatch:',
      permissions,
      'jobs:',
      '  release:',
      '    uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-release.yml@16.2.0',
      jobExtra,
      ''
    ].join('\n')
  };
}

const WITHOUT_ACTIONS = 'permissions:\n  contents: write\n  id-token: write\n  attestations: write';
const WITH_ACTIONS = 'permissions:\n  actions: write\n  contents: write\n  id-token: write\n  attestations: write';

describe('validateReleasePagesPermission', () => {
  it('should warn when the caller does not grant actions: write and the repository has the Pages workflow', () => {
    expect(validateReleasePagesPermission([PAGES, release(WITHOUT_ACTIONS)])).toEqual([{
      level: 'warning',
      message: '.github/workflows/release.yml:10 (job release) calls obsidian-plugin-release.yml without granting `actions: write`, so its `pages` job cannot start build-pages.yml after a release, and the documentation site keeps showing the previous release. Add `actions: write` to the permissions of the workflow or of that job.',
      ruleId: 'release-pages-permission'
    }]);
  });

  it('should warn when no permissions are written at all', () => {
    expect(validateReleasePagesPermission([PAGES, release('')])).toHaveLength(1);
  });

  it('should pass a caller that grants actions: write, in the workflow, in the job or through write-all', () => {
    expect(validateReleasePagesPermission([PAGES, release(WITH_ACTIONS)])).toEqual([]);
    expect(validateReleasePagesPermission([PAGES, release(WITHOUT_ACTIONS, '    permissions:\n      actions: write\n      contents: write')])).toEqual([]);
    expect(validateReleasePagesPermission([PAGES, release('permissions: write-all')])).toEqual([]);
  });

  it('should let the job\'s permissions replace the workflow\'s', () => {
    expect(validateReleasePagesPermission([PAGES, release(WITH_ACTIONS, '    permissions:\n      contents: write')])).toHaveLength(1);
  });

  it('should skip a repository without the Pages workflow, or a caller that turns it off', () => {
    expect(validateReleasePagesPermission([release(WITHOUT_ACTIONS)])).toEqual([]);
    expect(validateReleasePagesPermission([PAGES, release(WITHOUT_ACTIONS, '    with:\n      pages-workflow: \'\'')])).toEqual([]);
  });

  it('should look for the Pages workflow the caller names', () => {
    const docs: WorkflowFile = { path: '.github/workflows/docs.yml', text: 'on: workflow_dispatch\n' };
    const files = [PAGES, docs, release(WITHOUT_ACTIONS, '    with:\n      pages-workflow: docs.yml')];
    expect(validateReleasePagesPermission(files)[0]?.message).toContain('cannot start docs.yml');
    expect(validateReleasePagesPermission([PAGES, release(WITHOUT_ACTIONS, '    with:\n      pages-workflow: missing.yml')])).toEqual([]);
  });

  it('should skip other workflows, jobs that run steps, and files that do not parse', () => {
    const ci: WorkflowFile = {
      path: '.github/workflows/ci.yml',
      text: 'jobs:\n  ci:\n    uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-ci.yml@16.2.0\n  local:\n    runs-on: ubuntu-24.04\n'
    };
    const broken: WorkflowFile = { path: '.github/workflows/broken.yml', text: 'jobs: [\n' };
    const empty: WorkflowFile = { path: '.github/workflows/empty.yml', text: '' };
    expect(validateReleasePagesPermission([PAGES, ci, broken, empty])).toEqual([]);
  });
});

describe('validateProjectReleasePagesPermission', () => {
  let rootFolder: string;

  beforeEach(async () => {
    rootFolder = await mkdtemp(join(tmpdir(), 'release-pages-permission-'));
    mockGetRootFolder.mockReturnValue(rootFolder);
  });

  afterEach(async () => {
    await rm(rootFolder, { force: true, recursive: true });
  });

  it('should read the workflows of the project root', async () => {
    await mkdir(join(rootFolder, '.github/workflows'), { recursive: true });
    for (const file of [PAGES, release(WITHOUT_ACTIONS)]) {
      await writeFile(join(rootFolder, file.path), file.text);
    }
    expect(await validateProjectReleasePagesPermission()).toHaveLength(1);
    expect(await validateProjectReleasePagesPermission({ rootFolder: join(rootFolder, 'missing') })).toEqual([]);
  });
});
