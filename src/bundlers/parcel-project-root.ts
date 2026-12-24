/**
 * @file
 *
 * Decides which folder parcel takes for the project root, which parcel has no option for.
 *
 * Parcel takes the folder of the nearest `yarn.lock`, `package-lock.json` or `pnpm-lock.yaml` above the entry point. It
 * does not know bun's lockfile, and the `.git` it also looks for has to be a file, so a project without one of those
 * three gets whichever folder above it happens to hold one: parcel then crawls that whole folder and reads its
 * `package.json` instead of the plugin's, and the build hangs or fails to resolve a package.
 */

import type { InitialParcelOptions } from '@parcel/types';

import {
  existsSync,
  readFileSync
} from 'node:fs';
import { createRequire } from 'node:module';
import {
  dirname,
  join,
  resolve
} from 'node:path';

/**
 * The file system parcel reads the project through.
 */
export type ParcelInputFileSystem = NonNullable<InitialParcelOptions['inputFS']>;

interface ParcelFileSystemModule {
  readonly NodeFS: new () => ParcelInputFileSystem;
}

interface WorkspaceRootPackageJson {
  readonly workspaces?: unknown;
}

const LOCKFILE_NAMES = ['bun.lock', 'bun.lockb', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'];

// Parcel asks for `.hg` in its project root lookup and in no other.
const PROJECT_ROOT_LOOKUP_FILE_NAME = '.hg';

/**
 * Creates the file system to hand to parcel as `inputFS`: parcel's own, except that its project root lookup finds the
 * given folder.
 *
 * Only the lookup in parcel's main process is changed, which is where the root is decided: a worker gets the resolved
 * root and a plain file system.
 *
 * @param projectRoot - The absolute path of the folder to take for the project root.
 * @returns The file system.
 */
export function createParcelInputFileSystem(projectRoot: string): ParcelInputFileSystem {
  // `@parcel/fs` is a dependency of `@parcel/core`, and it has to be the very copy parcel itself runs with.
  const parcelCoreRequire = createRequire(createRequire(import.meta.url).resolve('@parcel/core'));
  const { NodeFS } = parcelCoreRequire('@parcel/fs') as ParcelFileSystemModule;
  const fileSystem = new NodeFS();
  const findAncestorFile = fileSystem.findAncestorFile.bind(fileSystem);
  fileSystem.findAncestorFile = (fileNames, fromFolder, root): ReturnType<typeof findAncestorFile> =>
    // Parcel takes the folder of the file found and never reads the file.
    fileNames.includes(PROJECT_ROOT_LOOKUP_FILE_NAME) ? join(projectRoot, 'package.json') : findAncestorFile(fileNames, fromFolder, root);
  return fileSystem;
}

/**
 * Finds the folder parcel should take for the project root: the plugin's own, or the root of the workspace the plugin
 * belongs to, so a development build still watches the workspace's other packages.
 *
 * The nearest folder above the plugin's that holds a lockfile counts as a workspace root only when it declares a
 * workspace. Any other lockfile there belongs to a project that has nothing to do with the plugin.
 *
 * @param pluginFolder - The plugin's folder.
 * @returns The absolute path of the project root.
 */
export function findParcelProjectRoot(pluginFolder: string): string {
  const pluginRoot = resolve(pluginFolder);
  let folder = pluginRoot;
  while (!hasLockfile(folder)) {
    const parentFolder = dirname(folder);
    if (parentFolder === folder) {
      return pluginRoot;
    }
    folder = parentFolder;
  }
  return isWorkspaceRoot(folder) ? folder : pluginRoot;
}

function hasLockfile(folder: string): boolean {
  return LOCKFILE_NAMES.some((fileName) => existsSync(join(folder, fileName)));
}

function isWorkspaceRoot(folder: string): boolean {
  if (existsSync(join(folder, 'pnpm-workspace.yaml'))) {
    return true;
  }
  const packageJsonPath = join(folder, 'package.json');
  if (!existsSync(packageJsonPath)) {
    return false;
  }
  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf-8')) as WorkspaceRootPackageJson;
  return packageJson.workspaces !== undefined;
}
