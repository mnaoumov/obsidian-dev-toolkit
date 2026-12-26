/**
 * @file
 *
 * Seeds the `data.json` of the plugin under test before Obsidian opens the test vault, so the plugin reads it at its
 * first load and no reload is needed.
 *
 * `withPluginData` in `vitest-config.ts` is the turnkey form for a Vitest project. A project with a global setup of its
 * own merges {@link getPluginDataPopulate} into the `populate` map it already builds.
 */

import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';

import { getRootFolder } from '@mnaoumov/typescript-dev-toolkit/root';
import { join } from '@mnaoumov/typescript-lib/path';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { readFileSync } from 'node:fs';

import { ObsidianPluginRepoPaths } from '../obsidian-plugin-repo-paths.ts';

/**
 * The `environmentOptions` key `withPluginData` stores the data under, for the
 * `plugin-data-vitest-global-setup` module to read.
 */
export const PLUGIN_DATA_ENVIRONMENT_OPTION_NAME = 'obsidianPluginData';

const DATA_JSON = 'data.json';

/**
 * Options for {@link getPluginDataPopulate}.
 */
export interface GetPluginDataPopulateOptions {
  /**
   * The root folder of the plugin repo, holding its `manifest.json`. Defaults to the root of the current working
   * directory's project.
   */
  readonly rootFolder?: string;
}

/**
 * The part of a plugin's `manifest.json` this module reads.
 */
interface PluginManifestId {
  readonly id?: string;
}

/**
 * Builds the vault-relative file map holding the plugin's `data.json`, ready to hand to a global setup's `populate` or
 * to merge into a larger map.
 *
 * @param data - The `data.json` content.
 * @param options - The {@link GetPluginDataPopulateOptions}.
 * @returns The map of the vault-relative path to the file content.
 * @throws If the plugin's `manifest.json` cannot be read or names no id.
 */
export function getPluginDataPopulate(data: GenericObject, options: GetPluginDataPopulateOptions = {}): Record<string, string> {
  const rootFolder = options.rootFolder ?? ensureNonNullable(getRootFolder(), 'Could not find the project root');
  const manifestPath = join(rootFolder, ObsidianPluginRepoPaths.ManifestJson);
  const { id } = JSON.parse(readFileSync(manifestPath, 'utf-8')) as PluginManifestId;
  if (!id) {
    throw new Error(`${manifestPath} names no plugin id, so its ${DATA_JSON} cannot be seeded.`);
  }

  return {
    [join(ObsidianPluginRepoPaths.DotObsidian, ObsidianPluginRepoPaths.Plugins, id, DATA_JSON)]: JSON.stringify(data)
  };
}
