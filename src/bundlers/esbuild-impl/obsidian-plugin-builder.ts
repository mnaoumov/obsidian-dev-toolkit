/**
 * @file
 *
 * This module provides functionality to build and bundle an Obsidian plugin using esbuild.
 * It includes functions to handle the build process based on different build modes (development or production),
 * and it sets up various esbuild plugins to preprocess, lint, fix source maps, and copy files to the Obsidian plugins folder.
 */

/* v8 ignore start -- esbuild-based build pipeline with sass/svelte plugins and file watchers; requires a live esbuild context. */

import type {
  BuildContext,
  BuildOptions as EsbuildOptions,
  Plugin
} from 'esbuild';

import { customEsbuildOptionsPlugin } from '@mnaoumov/typescript-dev-toolkit/bundlers/esbuild-impl/custom-esbuild-options-plugin';
import { fixEsmPlugin } from '@mnaoumov/typescript-dev-toolkit/bundlers/esbuild-impl/fix-esm-plugin';
import { svelteWrapperPlugin } from '@mnaoumov/typescript-dev-toolkit/bundlers/esbuild-impl/svelte-wrapper-plugin';
import { CliTaskResult } from '@mnaoumov/typescript-dev-toolkit/cli-utils';
import { npmRun } from '@mnaoumov/typescript-dev-toolkit/npm-run';
import { resolvePathFromRoot } from '@mnaoumov/typescript-dev-toolkit/root';
import { invokeAsyncSafely } from '@mnaoumov/typescript-lib/async';
import { extractDefaultExportInterop } from '@mnaoumov/typescript-lib/object-utils';
import { join } from '@mnaoumov/typescript-lib/path';
import { context } from 'esbuild';
// eslint-disable-next-line import-x/no-rename-default -- We need a temp variable to apply `extractDefaultExportInterop()` fix below.
import sassPlugin_ from 'esbuild-sass-plugin';
import {
  existsSync,
  watch
} from 'node:fs';

import type { ObsidianPluginDeploymentOptions } from '../obsidian-plugin-build.ts';
import type { ObsidianPluginFeatureOptions } from '../obsidian-plugin-features.ts';

import { ObsidianPluginRepoPaths } from '../../obsidian-plugin-repo-paths.ts';
import { DEFAULT_OBSIDIAN_RUNTIME_FLOOR } from '../../obsidian-runtime.ts';
import {
  BuildMode,
  cleanObsidianPluginDistFolder,
  completeObsidianPluginDistFolder,
  getObsidianPluginBanner,
  OBSIDIAN_PLUGIN_EXTERNALS,
  resolveObsidianPluginBuildContext,
  shouldPreserveSymlinks
} from '../obsidian-plugin-build.ts';
import { assertMainJsLoadsOnMobile } from '../obsidian-plugin-mobile-load-check.ts';
import { assertReleaseFilesWithinSizeLimit } from '../obsidian-plugin-release-file-size.ts';
import { copyToObsidianPluginsFolderPlugin } from './copy-to-obsidian-plugins-folder-plugin.ts';
import {
  getEsbuildFeatureBuildOptions,
  getEsbuildFeaturePlugins,
  getSassPluginOptionsList
} from './feature-options.ts';
import { fixSourceMapsPlugin } from './fix-source-maps-plugin.ts';
import { ignoreListSourceMapPlugin } from './ignore-list-source-map-plugin.ts';
import { preprocessPlugin } from './preprocess-plugin.ts';
import { renameCssPlugin } from './rename-css-plugin.ts';

const sassPlugin = extractDefaultExportInterop(sassPlugin_);

/**
 * Debounce window for restarting a development build after `node_modules` changes. A reinstall or a
 * dependency rebuild touches many files in quick succession, so we wait for the churn to settle
 * before restarting once.
 */
const NODE_MODULES_RESTART_DEBOUNCE_IN_MILLISECONDS = 1000;

export { BuildMode } from '../obsidian-plugin-build.ts';

/**
 * Banner text to be included at the top of the generated files.
 */
export const banner = getObsidianPluginBanner('esbuild');

/**
 * Options for {@link buildObsidianPlugin}.
 */
export interface BuildObsidianPluginParams extends ObsidianPluginDeploymentOptions, ObsidianPluginFeatureOptions {
  /**
   * Custom esbuild plugins to be used during the build process.
   */
  readonly customEsbuildPlugins?: Plugin[];

  /**
   * Customizes the `esbuild` options.
   */
  readonly customizeEsbuildOptions?: (options: EsbuildOptions) => void;

  /**
   * Additional source-path patterns DevTools skips when attributing console messages.
   * Shared debug and monkey-around wrappers are always included. Pass `false` to disable ignore maps.
   *
   * @default `[]`
   */
  readonly ignoreListSources?: false | readonly RegExp[];

  /**
   * A build mode, either `Development` or `Production`
   */
  readonly mode: BuildMode;
}

/**
 * Build parameters without the mode field, for use with {@link build} and {@link dev}.
 */
export interface BuildOptions extends ObsidianPluginDeploymentOptions, ObsidianPluginFeatureOptions {
  /**
   * Custom esbuild plugins to be used during the build process.
   */
  readonly customEsbuildPlugins?: Plugin[];

  /**
   * Customizes the `esbuild` options.
   */
  readonly customizeEsbuildOptions?: (options: EsbuildOptions) => void;

  /**
   * Additional source-path patterns DevTools skips when attributing console messages.
   * Shared debug and monkey-around wrappers are always included. Pass `false` to disable ignore maps.
   *
   * @default `[]`
   */
  readonly ignoreListSources?: false | readonly RegExp[];
}

/**
 * Builds the Obsidian plugin in production mode using esbuild.
 *
 * @param options - Optional build parameters (mode is set to Production automatically).
 * @returns A {@link Promise} that resolves when the build is complete.
 */
export async function build(options?: BuildOptions): Promise<void> {
  const result = await buildObsidianPlugin({ ...options, mode: BuildMode.Production });
  result.throwOnFailure();
}

/**
 * Builds the Obsidian plugin based on the specified mode and configuration folder.
 *
 * @param params - The parameters for building the plugin.
 * @returns A {@link Promise} that resolves to a {@link CliTaskResult} indicating the success or failure of the build.
 */
export async function buildObsidianPlugin(params: BuildObsidianPluginParams): Promise<CliTaskResult> {
  await npmRun('build:compile');
  const buildContext = await resolveObsidianPluginBuildContext(params);
  const {
    distFolder,
    entryPoint,
    isProductionBuild,
    lineLimit,
    mainJsPath: distPath,
    obsidianConfigFolder,
    pluginName,
    reload
  } = buildContext;

  await cleanObsidianPluginDistFolder(distFolder);
  await completeObsidianPluginDistFolder(buildContext);

  const cssPath = join(distFolder, ObsidianPluginRepoPaths.StylesCss);
  const featureParams = { features: params, isProductionBuild };
  const buildOptions: EsbuildOptions = {
    ...getEsbuildFeatureBuildOptions(featureParams),
    banner: {
      js: banner
    },
    bundle: true,
    /*
     * `conditions`, `mainFields` and `platform` are one decision, read together.
     *
     * The bundle is ONE `main.js` loaded both in Electron on desktop and in a bare WebView on a phone, so a
     * dependency must resolve to its browser build. esbuild ADDS a condition of its own for `platform: 'node'`
     * (`node`) and for `platform: 'browser'` (`browser`), and a `conditions` list cannot take one away. With
     * `platform: 'node'` the effective set was `{ browser, node, import/require, default }`, so a package whose
     * `exports` map lists `node` before `browser` shipped its Node build to phones — `fflate`'s `esm/index.mjs`
     * opens with `createRequire` from `module`, which threw at load on mobile.
     *
     * `platform: 'neutral'` adds no platform condition, leaving exactly `browser` from the list below. It is
     * chosen over `platform: 'browser'` because that one also changes what this bundle has always relied on:
     * it defines `process.env.NODE_ENV` and applies a package's `browser` field remapping (which can stub a
     * Node builtin to an empty object, breaking a dependency's desktop-only path). `mainFields` restates the
     * `node` platform's default, because `neutral` has none of its own. Node builtins are marked external by name
     * below — `node:*` included, since only `platform: 'node'` marks that prefix external by itself.
     *
     * Measured over 31 plugins built on this library, 2026-09-23, against `platform: 'node'`: the only modules
     * that change are `vfile`, `unist-util-visit-parents` and `yaml` (each now takes its browser build instead
     * of one importing `node:process` / `node:path` / `node:url`) and `esm-env`'s Node flag, which now reads
     * false. Everything else in every bundle is identical up to identifier renaming.
     */
    conditions: ['browser'],
    entryPoints: [entryPoint],
    external: [...OBSIDIAN_PLUGIN_EXTERNALS, 'node:*'],
    format: 'cjs',
    keepNames: true,
    // A minified bundle is otherwise a few very long lines, which the community directory's release scanner reports.
    ...(isProductionBuild && lineLimit !== false && { lineLimit }),
    logLevel: 'info',
    mainFields: ['main', 'module'],
    /*
     * Whitespace and syntax only: identifiers keep their names. Microsoft Defender scans a `main.js` with
     * shortened identifiers many times longer, and Obsidian opens two copies at startup (the vault file and
     * its `plugin-scripts` copy). Measured 2026-12-07 on a Windows 11 VM with `custom-attachment-location`
     * 17.5.0: about 1,000 ms of scanning per copy minified, about 70 ms with names kept, for a file 26% larger.
     * The cost varies by bundle: `CodeScript Toolkit` 15.6.0 grew 42%, from 4,853,643 to 6,908,200 bytes, past the 5 MB
     * file limit of Obsidian Sync Standard. `assertReleaseFilesWithinSizeLimit` now fails such a build. An over-limit
     * bundle deliberately does NOT fall back to `minifyIdentifiers` on its own (decided 2026-12-22): the fallback would
     * change the output's names and Defender cost silently at a size threshold, only this adapter could do it, and the
     * one case found was fixed better by a lighter dependency. The failure names `minifyIdentifiers` as a last resort.
     * `platform: 'neutral'` never defined `process.env.NODE_ENV`, so dropping full `minify` changes no define.
     */
    minifySyntax: isProductionBuild,
    minifyWhitespace: isProductionBuild,
    outfile: distPath,
    platform: 'neutral',
    plugins: [
      customEsbuildOptionsPlugin(params.customizeEsbuildOptions?.bind(params)),
      svelteWrapperPlugin(isProductionBuild),
      ...(await getEsbuildFeaturePlugins(featureParams)),
      ...getSassPluginOptionsList(featureParams).map((sassPluginOptions) => sassPlugin(sassPluginOptions)),
      renameCssPlugin(distFolder),
      preprocessPlugin(),
      fixEsmPlugin(),
      fixSourceMapsPlugin({ distPaths: [distPath, cssPath], isProductionBuild, pluginName }),
      ...(params.customEsbuildPlugins ?? []),
      ...(params.ignoreListSources === false ? [] : [ignoreListSourceMapPlugin(params.ignoreListSources)]),
      copyToObsidianPluginsFolderPlugin({ distFolder, isProductionBuild, obsidianConfigFolder, pluginName, reload })
    ],
    // The reproducible-build check builds a copy that reaches `node_modules` through a junction; resolving it would write
    // the project's real folder into the copy's module comments and source maps.
    preserveSymlinks: shouldPreserveSymlinks(),
    sourcemap: !isProductionBuild && 'inline',
    target: params.runtimeFloor ?? DEFAULT_OBSIDIAN_RUNTIME_FLOOR,
    treeShaking: true
  };

  const esbuildContext = await context(buildOptions);
  const result = await invokeEsbuild(esbuildContext, isProductionBuild);
  // Runs once the bundle is written; a development build is never checked.
  await assertReleaseFilesWithinSizeLimit(buildContext);
  await assertMainJsLoadsOnMobile(buildContext);
  if (!isProductionBuild) {
    watchNodeModulesAndRestart(params, esbuildContext);
  }
  return result;
}

/**
 * Builds the Obsidian plugin in development mode using esbuild with watch.
 *
 * In addition to esbuild's own source-graph watch, the development build also watches the plugin's
 * `node_modules` folder and restarts the whole build (including the type-check) when it changes, so a
 * dependency reinstall or rebuild is picked up.
 *
 * @param options - Optional build parameters (mode is set to Development automatically).
 * @returns A {@link Promise} that resolves to a {@link CliTaskResult} indicating the build result.
 */
// eslint-disable-next-line typescript-dev-toolkit/params-options-name-match -- Intentionally shares BuildOptions with build().
export async function dev(options?: BuildOptions): Promise<CliTaskResult> {
  return await buildObsidianPlugin({ ...options, mode: BuildMode.Development });
}

/**
 * Invokes the build process with the provided build context.
 *
 * @param buildContext - The build context generated by esbuild.
 * @param isProductionBuild - A boolean indicating whether the build is a production build.
 * @returns A {@link Promise} that resolves to a {@link CliTaskResult} indicating the success or failure of the build.
 */
export async function invokeEsbuild(buildContext: BuildContext, isProductionBuild: boolean): Promise<CliTaskResult> {
  if (isProductionBuild) {
    const result = await buildContext.rebuild();
    const isSuccess = result.errors.length === 0 && result.warnings.length === 0;
    return CliTaskResult.Success(isSuccess);
  }
  await buildContext.watch();
  return CliTaskResult.DoNotExit();
}

/**
 * Watches the plugin's `node_modules` folder and restarts the development build when it changes.
 *
 * The esbuild watcher only tracks files in its build graph and only ever re-bundles — it never
 * re-runs the `build:compile` type-check, and it ignores `node_modules` changes outside the graph
 * (a reinstall, or a dependency file not currently imported). On any (debounced) change anywhere in
 * the `node_modules` tree, the current build context is disposed and the whole development build is
 * restarted, re-running the full pipeline.
 *
 * @param params - The parameters the build was started with, used to restart it.
 * @param buildContext - The esbuild context to dispose before restarting.
 */
function watchNodeModulesAndRestart(params: BuildObsidianPluginParams, buildContext: BuildContext): void {
  const nodeModulesPath = resolvePathFromRoot({ path: ObsidianPluginRepoPaths.NodeModules });
  if (!nodeModulesPath || !existsSync(nodeModulesPath)) {
    return;
  }

  let restartTimeout: ReturnType<typeof setTimeout> | undefined;
  const watcher = watch(nodeModulesPath, { recursive: true }, () => {
    if (restartTimeout) {
      // eslint-disable-next-line obsidianmd/prefer-window-timers -- Node build-tool context; `window` is not available.
      clearTimeout(restartTimeout);
    }
    // eslint-disable-next-line obsidianmd/prefer-window-timers -- Node build-tool context; `window` is not available.
    restartTimeout = setTimeout(() => {
      invokeAsyncSafely(restart);
    }, NODE_MODULES_RESTART_DEBOUNCE_IN_MILLISECONDS);
  });

  async function restart(): Promise<void> {
    console.warn('Detected changes in node_modules. Restarting the build...');
    watcher.close();
    await buildContext.dispose();
    await buildObsidianPlugin(params);
  }
}

/* v8 ignore stop */
