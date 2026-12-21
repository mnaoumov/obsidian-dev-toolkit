/**
 * @file
 *
 * Holds a plugin release to the oldest `@mnaoumov/obsidian-lib` this toolkit accepts in a plugin's bundle:
 * {@link OBSIDIAN_LIB_FLOOR}. A release of `obsidian-lib` below it carries a defect serious enough that a plugin
 * bundling it must not ship, so `updateVersion` stops before the release and `check-plugin` reports it.
 *
 * The version read is the one the build bundles: the lockfile's `node_modules/@mnaoumov/obsidian-lib` entry, else
 * that folder's `package.json`. A plugin with neither does not use `obsidian-lib` and passes.
 *
 * To raise the floor, change {@link OBSIDIAN_LIB_FLOOR} (version and reason) and nothing else; the commit carrying it is
 * the changelog line.
 */

import { getRootFolder } from '@mnaoumov/typescript-dev-toolkit/root';
import { join } from '@mnaoumov/typescript-lib/path';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { readFile } from 'node:fs/promises';
import {
  lt,
  valid
} from 'semver';

import type {
  PluginCheckFinding,
  PluginPackageVersionSources
} from './plugin-release-checks.ts';

/**
 * The npm name of the library the floor applies to.
 */
export const OBSIDIAN_LIB_PACKAGE_NAME = '@mnaoumov/obsidian-lib';

/**
 * The oldest `@mnaoumov/obsidian-lib` a plugin release may bundle, and why.
 */
export interface ObsidianLibFloor {
  /**
   * The defect every release below {@link ObsidianLibFloor.version} carries, for the error message.
   */
  readonly reason: string;

  /**
   * The oldest accepted version.
   */
  readonly version: string;
}

/**
 * The floor. Raise it, with its reason, when a later `obsidian-lib` fixes a defect of the same weight.
 */
export const OBSIDIAN_LIB_FLOOR: ObsidianLibFloor = {
  reason: 'below it, ensureMetadataCacheReady waits on metadataCache.onCleanCache alone, which returns at once before Obsidian has queued its start-up parse work, so a plugin\'s whole-vault start-up pass runs during indexing',
  version: '13.2.0'
};

/**
 * Options for {@link validateProjectObsidianLibFloor}.
 */
export interface ValidateProjectObsidianLibFloorOptions {
  /**
   * The floor to compare with. Defaults to {@link OBSIDIAN_LIB_FLOOR}.
   */
  readonly floor?: ObsidianLibFloor;

  /**
   * The project root. Defaults to the root of the current working directory's project.
   */
  readonly rootFolder?: string;
}

/**
 * Reads the installed `@mnaoumov/obsidian-lib` version: the lockfile's
 * `packages["node_modules/@mnaoumov/obsidian-lib"].version`, else the `version` of
 * `node_modules/@mnaoumov/obsidian-lib/package.json`.
 *
 * @param sources - The parsed lockfile, and the installed package's `package.json` as `packageJson`.
 * @returns The version, or `null` when neither names one.
 */
export function readObsidianLibVersion(sources: PluginPackageVersionSources): null | string {
  const packages = readRecord(sources.packageLockJson)?.['packages'];
  const lockVersion = readRecord(readRecord(packages)?.[`node_modules/${OBSIDIAN_LIB_PACKAGE_NAME}`])?.['version'];
  if (typeof lockVersion === 'string') {
    return lockVersion;
  }

  const installedVersion = readRecord(sources.packageJson)?.['version'];
  return typeof installedVersion === 'string' ? installedVersion : null;
}

/**
 * Validates the installed `@mnaoumov/obsidian-lib` version against the floor.
 *
 * @param version - The installed version, from {@link readObsidianLibVersion}, or `null` when none is installed.
 * @param floor - The floor. Defaults to {@link OBSIDIAN_LIB_FLOOR}.
 * @returns An `obsidian-lib-below-floor` error when the version is below the floor, an `obsidian-lib-version-invalid`
 *   warning when it is not a version, and nothing otherwise.
 */
export function validateObsidianLibFloor(version: null | string, floor: ObsidianLibFloor = OBSIDIAN_LIB_FLOOR): PluginCheckFinding[] {
  if (version === null) {
    return [];
  }

  if (valid(version) === null) {
    return [{
      level: 'warning',
      message: `The installed ${OBSIDIAN_LIB_PACKAGE_NAME} version "${version}" is not a version, so it cannot be compared with the floor ${floor.version}.`,
      ruleId: 'obsidian-lib-version-invalid'
    }];
  }

  if (!lt(version, floor.version)) {
    return [];
  }

  return [{
    level: 'error',
    message: `The plugin bundles ${OBSIDIAN_LIB_PACKAGE_NAME} ${version}, below the floor ${floor.version}: ${floor.reason}. Run \`npm update ${OBSIDIAN_LIB_PACKAGE_NAME}\`, or \`npm install ${OBSIDIAN_LIB_PACKAGE_NAME}@^${floor.version}\` when its range in package.json stops below the floor.`,
    ruleId: 'obsidian-lib-below-floor'
  }];
}

/**
 * Checks the project's installed `@mnaoumov/obsidian-lib` against the floor, reading `package-lock.json` and
 * `node_modules/@mnaoumov/obsidian-lib/package.json`.
 *
 * @param options - The {@link ValidateProjectObsidianLibFloorOptions}.
 * @returns A {@link Promise} that resolves to the findings of {@link validateObsidianLibFloor}.
 */
export async function validateProjectObsidianLibFloor(options: ValidateProjectObsidianLibFloorOptions = {}): Promise<PluginCheckFinding[]> {
  const rootFolder = options.rootFolder ?? ensureNonNullable(getRootFolder(), 'Could not find the project root');
  const version = readObsidianLibVersion({
    packageJson: await readJsonFile(join(rootFolder, 'node_modules', OBSIDIAN_LIB_PACKAGE_NAME, 'package.json')),
    packageLockJson: await readJsonFile(join(rootFolder, 'package-lock.json'))
  });
  return validateObsidianLibFloor(version, options.floor);
}

async function readJsonFile(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf-8'));
  } catch {
    return undefined;
  }
}

function readRecord(value: unknown): null | Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : null;
}
