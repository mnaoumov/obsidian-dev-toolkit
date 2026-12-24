import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
  dirname,
  join,
  parse
} from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

import {
  createParcelInputFileSystem,
  findParcelProjectRoot
} from './parcel-project-root.ts';

let outerFolder = '';
let pluginFolder = '';

beforeEach(() => {
  outerFolder = mkdtempSync(join(tmpdir(), 'obsidian-dev-toolkit-parcel-project-root-'));
  pluginFolder = join(outerFolder, 'packages', 'plugin');
  mkdirSync(join(pluginFolder, 'src'), { recursive: true });
});

afterEach(() => {
  rmSync(outerFolder, { force: true, recursive: true });
});

describe('findParcelProjectRoot', () => {
  it.each(['bun.lock', 'bun.lockb', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'])('takes the plugin\'s folder when it holds %s', (fileName) => {
    writeOuterFile('package-lock.json');
    writeOuterFile('package.json', '{ "workspaces": ["packages/*"] }');
    writeFileSync(join(pluginFolder, fileName), '');
    expect(findParcelProjectRoot(pluginFolder)).toBe(pluginFolder);
  });

  it('takes the plugin\'s folder when no folder above holds a lockfile', () => {
    expect(findParcelProjectRoot(pluginFolder)).toBe(pluginFolder);
  });

  it('ignores the lockfile of an unrelated project above the plugin', () => {
    writeOuterFile('package-lock.json');
    expect(findParcelProjectRoot(pluginFolder)).toBe(pluginFolder);
    writeOuterFile('package.json', '{ "name": "unrelated" }');
    expect(findParcelProjectRoot(pluginFolder)).toBe(pluginFolder);
  });

  it('takes the root of the workspace the plugin belongs to', () => {
    writeOuterFile('bun.lock');
    writeOuterFile('package.json', '{ "workspaces": ["packages/*"] }');
    expect(findParcelProjectRoot(pluginFolder)).toBe(outerFolder);
  });

  it('takes the root of a pnpm workspace', () => {
    writeOuterFile('pnpm-lock.yaml');
    writeOuterFile('pnpm-workspace.yaml');
    expect(findParcelProjectRoot(pluginFolder)).toBe(outerFolder);
  });
});

describe('createParcelInputFileSystem', () => {
  it('answers parcel\'s project root lookup with the given folder, and every other lookup from the disk', () => {
    writeOuterFile('package-lock.json');
    const fileSystem = createParcelInputFileSystem(pluginFolder);
    const sourceFolder = join(pluginFolder, 'src');
    const { root } = parse(sourceFolder);
    const projectRootFile = fileSystem.findAncestorFile(['yarn.lock', 'package-lock.json', 'pnpm-lock.yaml', '.git', '.hg'], sourceFolder, root);
    expect(dirname(projectRootFile ?? '')).toBe(pluginFolder);
    expect(fileSystem.findAncestorFile(['package-lock.json'], sourceFolder, root)).toBe(join(outerFolder, 'package-lock.json'));
  });
});

function writeOuterFile(fileName: string, contents = ''): void {
  writeFileSync(join(outerFolder, fileName), contents);
}
