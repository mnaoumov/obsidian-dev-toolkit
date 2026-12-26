/**
 * @file
 *
 * `obsidian-integration-testing`'s own Vitest `globalSetup`, with the plugin's `data.json` seeded before Obsidian opens
 * the vault. The data comes from the project's `environmentOptions`, where `withPluginData` puts it; that function also
 * names this module in the project's `globalSetup`, in place of `obsidian-integration-testing/vitest-global-setup-plugin`.
 */

import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';
import type { VitestGlobalSetup } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import type { TestProject } from 'vitest/node';

import { createSetup } from 'obsidian-integration-testing/vitest-global-setup-plugin';

import {
  getPluginDataPopulate,
  PLUGIN_DATA_ENVIRONMENT_OPTION_NAME
} from './plugin-data.ts';

/**
 * Vitest global setup: creates the temp vault with the plugin's `data.json` in it, then installs and enables the plugin
 * under test.
 *
 * The teardown is returned rather than exported, because the projects of one run can share this module, and each has a
 * vault of its own.
 *
 * @param project - The Vitest test project.
 * @returns A {@link Promise} that resolves, when the vault is ready, to the teardown that removes it.
 * @throws If the project carries no plugin data.
 */
export async function setup(project: TestProject): Promise<VitestGlobalSetup['teardown']> {
  const environmentOptions = project.config.environmentOptions as Record<string, unknown> | undefined;
  const data = environmentOptions?.[PLUGIN_DATA_ENVIRONMENT_OPTION_NAME];
  if (typeof data !== 'object' || data === null) {
    throw new Error(`The project ${project.name} carries no plugin data to seed. Build it with \`withPluginData\`.`);
  }

  const globalSetup = createSetup({ populate: () => getPluginDataPopulate(data as GenericObject, { rootFolder: project.config.root }) });
  await globalSetup.setup(project);
  return globalSetup.teardown;
}
