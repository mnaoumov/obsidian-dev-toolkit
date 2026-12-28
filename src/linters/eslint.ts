/**
 * @file
 *
 * Lints an Obsidian plugin with ESLint: the generic runner from `@mnaoumov/typescript-dev-toolkit`, which copies
 * this package's `eslint.config.mts` template into a project that has no configuration yet.
 *
 * The runner then checks the project's `.env.example` (since `@mnaoumov/typescript-dev-toolkit` 17.0.0; an older one
 * ignores the option). It finds the keys the project's own code reads, so it cannot see `OBSIDIAN_CONFIG_FOLDER`, which
 * this package's development build reads. The key is therefore added here for a plugin.
 */

import type { LintOptions } from '@mnaoumov/typescript-dev-toolkit/linters/eslint';

import { lint as lintGeneric } from '@mnaoumov/typescript-dev-toolkit/linters/eslint';
import { RepoPaths } from '@mnaoumov/typescript-dev-toolkit/repo-paths';
import { getRootFolder } from '@mnaoumov/typescript-dev-toolkit/root';

import { getTemplateFilePath } from '../templates.ts';
import { isPluginRoot } from './plugin-description.ts';

type EnvExampleOptions = NonNullable<LintOptions['envExample']>;

const PLUGIN_ENV_EXAMPLE_KEYS: Readonly<Record<string, string>> = {
  OBSIDIAN_CONFIG_FOLDER: 'read by the development build'
};

/**
 * Plugins installed in a vault kept in the repository: their code is not the project's own.
 */
// eslint-disable-next-line obsidianmd/hardcoded-config-path -- A glob over repository files, checked with no vault open.
const PLUGIN_ENV_EXAMPLE_IGNORED_PATHS: readonly string[] = ['**/.obsidian/**'];

/**
 * Lints the project with ESLint, then checks its `.env.example`. In a plugin (a project with a `manifest.json` and a
 * `src/main.ts`) that file must also name `OBSIDIAN_CONFIG_FOLDER`, beside whatever `options.envExample` adds.
 *
 * @param options - The {@link LintOptions}.
 */
export async function lint(options?: LintOptions): Promise<void> {
  const envExample = getEnvExampleOptions(options?.envExample);
  await lintGeneric({
    defaultConfigFilePath: getTemplateFilePath(RepoPaths.EslintConfigMts),
    ...options,
    ...(envExample && { envExample })
  });
}

function getEnvExampleOptions(options?: EnvExampleOptions): EnvExampleOptions | null {
  const rootFolder = getRootFolder();
  if (rootFolder === null || !isPluginRoot(rootFolder)) {
    return options ?? null;
  }

  return {
    additionalKeys: { ...PLUGIN_ENV_EXAMPLE_KEYS, ...options?.additionalKeys },
    ignoredPaths: [...PLUGIN_ENV_EXAMPLE_IGNORED_PATHS, ...(options?.ignoredPaths ?? [])]
  };
}
export { type LintOptions } from '@mnaoumov/typescript-dev-toolkit/linters/eslint';
