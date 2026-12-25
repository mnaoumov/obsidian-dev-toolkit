/**
 * @file
 *
 * Builds an Obsidian plugin with webpack: a webpack plugin that gives a build the same `main.js` +
 * `styles.css` + `manifest.json` layout the esbuild builder produces, deploys a watch build into the vault,
 * and fills in only the options the consumer's own `webpack.config` leaves unset.
 *
 * `webpack` is an optional peer dependency. This module only imports its types and reaches webpack's
 * classes through `compiler.webpack`, so a plugin built with esbuild installs nothing extra.
 */

import type {
  Compilation,
  Compiler,
  RuleSetRule,
  RuleSetUseItem,
  WebpackOptionsNormalized,
  WebpackPluginInstance
} from 'webpack';

import { extractDefaultExportInterop } from '@mnaoumov/typescript-lib/object-utils';
import { extname } from '@mnaoumov/typescript-lib/path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import type { ObsidianPluginDeploymentOptions } from './obsidian-plugin-build.ts';
import type {
  ObsidianPluginFeatureOptions,
  ObsidianPluginStylesOptions
} from './obsidian-plugin-features.ts';
import type { ObsidianPluginWebpackLoaderOptions } from './obsidian-plugin-webpack-loader.ts';

import { ObsidianPluginRepoPaths } from '../obsidian-plugin-repo-paths.ts';
import { DEFAULT_OBSIDIAN_RUNTIME_FLOOR } from '../obsidian-runtime.ts';
import {
  BuildMode,
  cleanObsidianPluginDistFolder,
  completeObsidianPluginDistFolder,
  getObsidianPluginBanner,
  getObsidianPluginDistFolder,
  getObsidianPluginEntryPoint,
  isCssFileName,
  isObsidianPluginExternal,
  mergeCssAssets,
  resolveObsidianPluginBuildContext
} from './obsidian-plugin-build.ts';
import {
  getFrameworkDefines,
  isPostcssNeeded,
  requireOptionalPeer,
  resolveOptionalPeer
} from './obsidian-plugin-features.ts';
import { limitMainJsLineLength } from './obsidian-plugin-line-limit.ts';
import { assertMainJsLoadsOnMobile } from './obsidian-plugin-mobile-load-check.ts';
import { assertReleaseFilesWithinSizeLimit } from './obsidian-plugin-release-file-size.ts';
import { deployToObsidianPluginsFolder } from './obsidian-plugins-folder-deployment.ts';

/**
 * Parameters for {@link getWebpackFeatureRules}.
 */
export interface GetWebpackFeatureRulesParams {
  /**
   * The path of `css-loader`, for the stylesheet rule.
   */
  readonly cssLoaderPath: string;

  /**
   * The build features.
   */
  readonly features: ObsidianPluginFeatureOptions;

  /**
   * Whether this is a production build.
   */
  readonly isProductionBuild: boolean;

  /**
   * The path of the toolkit's own loader.
   */
  readonly loaderPath: string;

  /**
   * The path of `mini-css-extract-plugin`'s loader, for the stylesheet rule.
   */
  readonly miniCssExtractLoaderPath: string;
}

/**
 * Options for {@link ObsidianPluginWebpackPlugin}.
 */
export interface ObsidianPluginWebpackPluginOptions extends ObsidianPluginDeploymentOptions, ObsidianPluginFeatureOptions {
  /**
   * The build mode. Defaults to {@link BuildMode.Development} when webpack watches (`webpack --watch`) or
   * its `mode` is `development`, and {@link BuildMode.Production} otherwise.
   */
  readonly mode?: BuildMode;
}

/**
 * The part of `minimizer-webpack-plugin`, webpack's own dependency, the adapter uses: the plugin class and its
 * `terser` minify function.
 */
export interface WebpackMinimizerPluginClass {
  /**
   * The minify function that runs `terser`.
   */
  readonly terserMinify: unknown;

  /**
   * Creates the minimizer plugin.
   *
   * @param options - The minify function and the options handed to it.
   */
  new (options: WebpackMinimizerPluginOptions): WebpackPluginInstance;
}

/**
 * The options of `minimizer-webpack-plugin` the adapter sets.
 */
export interface WebpackMinimizerPluginOptions {
  /**
   * The minify function.
   */
  readonly minify: unknown;

  /**
   * The options handed to the minify function.
   */
  readonly minimizerOptions: object;
}

interface ApplyWebpackOptionDefaultsOptions {
  readonly mode: BuildMode;
  readonly runtimeFloor: string | undefined;
}

/**
 * The callback webpack's function form of `externals` takes.
 */
type ExternalsCallback = (error?: Error | null, result?: string) => void;

/**
 * The argument webpack's function form of `externals` receives.
 */
interface ExternalsData {
  readonly request?: string;
}

/**
 * The `mini-css-extract-plugin` class.
 */
interface MiniCssExtractPluginClass {
  readonly loader: string;
  new (): WebpackPluginInstance;
}

/**
 * The part of `mini-css-extract-plugin` the adapter uses.
 */
interface MiniCssExtractPluginModule {
  readonly default: MiniCssExtractPluginClass;
}

/**
 * The part of `unplugin-vue/webpack` the adapter uses.
 */
interface UnpluginVueWebpackModule {
  readonly default: () => WebpackPluginInstance;
}

const PLUGIN_NAME = 'ObsidianPluginWebpackPlugin';
// The `compress.passes` webpack itself gives `terser` when nobody configured it.
const TERSER_COMPRESS_PASSES = 2;
// The own minifier of webpack 5.114.0 to 5.114.3 (`webpack.javascript.jsMinify`) compresses `a != null ? a : a = b`,
// What a lowered `a ??= b` is, into the invalid `a??a=b` when it may use ES2020 syntax. 5.114.4 fixed it, but the peer
// Range admits the broken versions, and ES2017 keeps every ES2020 rewrite out of the output. Only the fallback, when
// `terser` cannot be reached through webpack, hands that minifier anything.
const WEBPACK_MINIFIER_ECMA = 2017;
const MINI_CSS_EXTRACT_PLUGIN = 'mini-css-extract-plugin';

/**
 * A webpack plugin that builds an Obsidian plugin.
 *
 * What it does, each only when the consumer's config has not said otherwise:
 *
 * - `entry` is `src/main.ts`, and `mode` follows the build mode.
 * - The output is one CommonJS (`commonjs2`) `main.js` in `dist/build` (`dist/dev` in development), with no
 *   async chunks, so a dynamic import cannot become a sibling file.
 * - `target` is `node`, which is what Obsidian's renderer runs, so Node builtins resolve, while the export
 *   conditions are the browser's (`browser`, `webpack`, the mode, `module`, `import`, `require`, and never `node`),
 *   so packages hand over their browser builds, as on mobile they must.
 * - `devtool` is an inline source map in development only.
 *
 * And always: Obsidian's own modules (`obsidian`, `electron`, CodeMirror, Lezer) and the Node builtins are
 * external beside the consumer's own `externals`, the generated-file banner heads `main.js`, license
 * comments a minimizer extracted into `main.js.LICENSE.txt` (which no Obsidian release ships) are put back
 * into `main.js`, the output folder is emptied before the first build, every emitted CSS file ends up in
 * `styles.css`, `manifest.json` (and in development `.hotreload`) is copied beside it, and a development
 * build is deployed into the vault named by `OBSIDIAN_CONFIG_FOLDER`.
 *
 * TypeScript stays the consumer's choice of loader, as it would be without this plugin. The build features
 * ({@link ObsidianPluginFeatureOptions}) are the plugin's:
 *
 * - `framework: 'react' | 'preact'` needs nothing here: the TypeScript loader reads the automatic JSX runtime from the
 *   toolkit's tsconfig preset, and webpack's `mode` defines `process.env.NODE_ENV`.
 * - `framework: 'solid' | 'svelte'` adds rules that compile the components with the toolkit's shared transforms, and
 *   `'vue'` applies `unplugin-vue` and defines Vue's feature flags.
 * - `styles` adds the one rule every stylesheet goes through (PostCSS and Tailwind, then `css-loader`, scoping
 *   `*.module.css` only with `cssModules`, then `mini-css-extract-plugin`), and applies `mini-css-extract-plugin`
 *   unless the config already does; leave your own `.css` rule out. `styles: {}` compiles plain CSS.
 * - `wasm` imports a `.wasm` module as its bytes.
 */
export class ObsidianPluginWebpackPlugin implements WebpackPluginInstance {
  private readonly options: ObsidianPluginWebpackPluginOptions;

  /**
   * Creates the plugin.
   *
   * @param options - The {@link ObsidianPluginWebpackPluginOptions}.
   */
  // eslint-disable-next-line typescript-dev-toolkit/params-options-name-match -- The published name of the plugin's options.
  public constructor(options: ObsidianPluginWebpackPluginOptions = {}) {
    this.options = options;
  }

  /* v8 ignore start -- Webpack hooks; exercised by the bundler integration test against a real webpack build. */
  /**
   * Applies the plugin to a webpack compiler.
   *
   * @param compiler - The webpack compiler.
   */
  public apply(compiler: Compiler): void {
    const mode = this.options.mode ?? getWebpackBuildMode(compiler.options);
    applyWebpackOptionDefaults(compiler.options, { mode, runtimeFloor: this.options.runtimeFloor });
    applyWebpackFeatures(compiler, this.options, mode === BuildMode.Production);
    // Added at the report stage, after minification, which would otherwise strip it as an ordinary comment.
    new compiler.webpack.BannerPlugin({
      banner: getObsidianPluginBanner('webpack'),
      raw: true,
      stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_REPORT,
      test: /\.js$/u
    }).apply(compiler);

    const buildContextPromise = resolveObsidianPluginBuildContext({
      ...this.options,
      ...(compiler.options.output.path !== undefined && { distFolder: compiler.options.output.path }),
      mode
    });
    let isDistFolderCleaned = false;

    async function prepare(): Promise<void> {
      const buildContext = await buildContextPromise;
      if (isDistFolderCleaned) {
        return;
      }
      isDistFolderCleaned = true;
      await cleanObsidianPluginDistFolder(buildContext.distFolder);
    }
    compiler.hooks.beforeRun.tapPromise(PLUGIN_NAME, prepare);
    compiler.hooks.watchRun.tapPromise(PLUGIN_NAME, prepare);

    compiler.hooks.thisCompilation.tap(PLUGIN_NAME, (compilation) => {
      compilation.hooks.processAssets.tap(
        { name: PLUGIN_NAME, stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_SUMMARIZE },
        () => {
          renameWebpackCssAssets(compilation, compiler);
          inlineExtractedLicenses(compilation, compiler);
        }
      );
    });

    compiler.hooks.afterEmit.tapPromise(PLUGIN_NAME, async (compilation) => {
      if (compilation.getStats().hasErrors()) {
        return;
      }
      const buildContext = await buildContextPromise;
      // The minimizer, `terser` by default, writes a bundle on a few long lines, so it is re-printed onto shorter ones.
      await limitMainJsLineLength(buildContext);
      await completeObsidianPluginDistFolder(buildContext);
      await assertReleaseFilesWithinSizeLimit(buildContext);
      await assertMainJsLoadsOnMobile(buildContext);
      await deployToObsidianPluginsFolder(buildContext);
    });
  }
  /* v8 ignore stop */
}

/**
 * Has webpack minify a production `main.js` with `terser`, keeping identifier names, as the esbuild builder does:
 * Microsoft Defender scans a `main.js` with shortened names many times longer. `terser` still compresses and strips
 * whitespace.
 *
 * From 5.114 webpack's default JavaScript minifier is its own `jsMinify`, which miscompiled code in its first weeks,
 * some of it silently (webpack/webpack#24363, #24375, since fixed), while the mobile-load check catches only a bundle
 * that does not parse or load. So, given `minimizer-webpack-plugin` (webpack's own dependency), the JavaScript goes to its
 * `terserMinify` with the `compress` webpack itself defaults to plus `mangle: false`, and webpack's default minimizer is
 * kept, with JavaScript turned off, for the CSS and HTML it minifies. Without it, webpack's own minifier gets the same
 * options and `ecma: 2017`, which keeps the `??=` miscompile of 5.114.0 to 5.114.3 out.
 *
 * Only when the consumer configured no minimizer of their own and no JavaScript minimizer options.
 *
 * @param optimization - The normalized `optimization` options, changed in place.
 * @param minimizerPlugin - The `minimizer-webpack-plugin` class, from {@link loadWebpackMinimizerPlugin}.
 */
export function applyWebpackMinimizeDefaults(
  optimization: Partial<Pick<WebpackOptionsNormalized['optimization'], 'minimizeOptions' | 'minimizer'>>,
  minimizerPlugin: null | WebpackMinimizerPluginClass
): void {
  if (optimization.minimizer !== undefined || optimization.minimizeOptions?.javascript !== undefined) {
    return;
  }
  const compress = { passes: TERSER_COMPRESS_PASSES };
  if (minimizerPlugin === null) {
    optimization.minimizeOptions = { ...optimization.minimizeOptions, javascript: { compress, ecma: WEBPACK_MINIFIER_ECMA, mangle: false } };
    return;
  }
  optimization.minimizer = [new minimizerPlugin({ minify: minimizerPlugin.terserMinify, minimizerOptions: { compress, mangle: false } }), '...'];
  optimization.minimizeOptions = { ...optimization.minimizeOptions, javascript: false };
}

/**
 * Checks that a value is the `minimizer-webpack-plugin` class with a `terserMinify`.
 *
 * @param value - The value `minimizer-webpack-plugin` exported.
 * @returns The value, as the plugin class.
 * @throws If the value is not a class with a `terserMinify` function.
 */
export function asWebpackMinimizerPluginClass(value: unknown): WebpackMinimizerPluginClass {
  if (typeof value !== 'function' || typeof (value as Partial<WebpackMinimizerPluginClass>).terserMinify !== 'function') {
    throw new TypeError('minimizer-webpack-plugin did not export a class with a terserMinify function.');
  }
  return value as WebpackMinimizerPluginClass;
}

/**
 * Decides the build mode of a webpack build from the consumer's config: development when webpack watches
 * or its `mode` is `development`, production otherwise.
 *
 * @param options - The normalized webpack options.
 * @returns The build mode.
 */
export function getWebpackBuildMode(options: Pick<WebpackOptionsNormalized, 'mode' | 'watch'>): BuildMode {
  return options.watch || options.mode === 'development' ? BuildMode.Development : BuildMode.Production;
}

/**
 * Builds the module rules the build features add, each running the toolkit's own loader: Solid's JSX before the
 * project's TypeScript loader, Svelte components and modules, `.wasm` modules as JavaScript, and with `styles` the
 * stylesheet rule.
 *
 * @param params - The {@link GetWebpackFeatureRulesParams}.
 * @returns The rules, empty when no feature needs one.
 */
export function getWebpackFeatureRules(params: GetWebpackFeatureRulesParams): RuleSetRule[] {
  const { cssLoaderPath, features, isProductionBuild, loaderPath, miniCssExtractLoaderPath } = params;
  const rules: RuleSetRule[] = [];

  function featureLoader(kind: ObsidianPluginWebpackLoaderOptions['kind'], styles?: ObsidianPluginStylesOptions): RuleSetUseItem[] {
    const options: ObsidianPluginWebpackLoaderOptions = { isProductionBuild, kind, ...(styles && { styles }) };
    return [{ loader: loaderPath, options }];
  }

  switch (features.framework) {
    case 'solid': {
      rules.push({ enforce: 'pre', test: /\.[jt]sx$/iu, use: featureLoader('jsx') });
      break;
    }
    case 'svelte': {
      rules.push(
        { test: /\.svelte$/iu, use: featureLoader('svelte') },
        { enforce: 'pre', test: /\.svelte\.[cm]?[jt]s$/iu, use: featureLoader('svelte') }
      );
      break;
    }
    case 'vue': {
      // `unplugin-vue` hands a `<script lang="ts">` block on as a module of its own after the project's TypeScript
      // Loader ran, so a post loader strips its types. Its id names the component and the block's language.
      rules.push({ enforce: 'post', test: /\.vue(?:\?|%3F).*lang\.ts$/iu, use: featureLoader('typescript') });
      break;
    }
    default: {
      break;
    }
  }
  if (features.wasm) {
    rules.push({ test: /\.wasm$/iu, type: 'javascript/auto', use: featureLoader('wasm') });
  }
  if (features.workers) {
    rules.push({ enforce: 'pre', resourceQuery: /^\?worker-source$/u, test: /\.worker\.[jt]s$/iu, type: 'javascript/auto', use: featureLoader('worker') });
  }
  if (features.styles) {
    rules.push({
      test: /\.p?css$/iu,
      use: [
        miniCssExtractLoaderPath,
        {
          loader: cssLoaderPath,
          options: {
            importLoaders: 1,
            modules: features.styles.cssModules ? { auto: true, namedExport: false } : false
          }
        },
        ...(isPostcssNeeded(features.styles) ? featureLoader('stylesheet', features.styles) : [])
      ]
    });
  }
  return rules;
}

/**
 * Loads `minimizer-webpack-plugin` through the project's webpack, which depends on it in every version the adapter
 * supports, so this package needs neither it nor `terser` as a dependency of its own.
 *
 * @param projectFolder - The project folder, the root folder by default.
 * @returns The plugin class, or `null` when webpack's copy cannot be loaded or has no `terserMinify`.
 */
export function loadWebpackMinimizerPlugin(projectFolder?: string): null | WebpackMinimizerPluginClass {
  try {
    const webpackPath = resolveOptionalPeer({ feature: 'webpack', packageName: 'webpack', ...(projectFolder !== undefined && { projectFolder }) });
    return asWebpackMinimizerPluginClass(extractDefaultExportInterop(createRequire(webpackPath)('minimizer-webpack-plugin')));
  } catch {
    return null;
  }
}

/**
 * Tells webpack's function form of `externals` to leave Obsidian's modules and the Node builtins to
 * `require()`.
 *
 * @param data - The request webpack is resolving.
 * @param callback - The callback to answer through.
 */
export function obsidianPluginWebpackExternals(data: ExternalsData, callback: ExternalsCallback): void {
  if (data.request !== undefined && isObsidianPluginExternal(data.request)) {
    callback(null, `commonjs2 ${data.request}`);
    return;
  }
  callback();
}

/* v8 ignore start -- Part of the webpack hooks above. */
/**
 * Applies the build features to a compiler: the rules of {@link getWebpackFeatureRules}, `mini-css-extract-plugin`
 * for `styles` unless the config already applies it, and `unplugin-vue` with Vue's feature flags for Vue.
 *
 * @param compiler - The webpack compiler.
 * @param features - The build features.
 * @param isProductionBuild - Whether this is a production build.
 */
function applyWebpackFeatures(compiler: Compiler, features: ObsidianPluginFeatureOptions, isProductionBuild: boolean): void {
  let miniCssExtractLoaderPath = '';
  let cssLoaderPath = '';
  if (features.styles) {
    const stylesFeature = 'styles';
    cssLoaderPath = resolveOptionalPeer({ feature: stylesFeature, packageName: 'css-loader' });
    const MiniCssExtractPlugin = extractDefaultExportInterop(
      requireOptionalPeer({ feature: stylesFeature, packageName: MINI_CSS_EXTRACT_PLUGIN }) as MiniCssExtractPluginModule
    );
    miniCssExtractLoaderPath = MiniCssExtractPlugin.loader;
    const hasMiniCssExtractPlugin = compiler.options.plugins.some((plugin) => plugin.constructor.name === 'MiniCssExtractPlugin');
    if (!hasMiniCssExtractPlugin) {
      new MiniCssExtractPlugin().apply(compiler);
    }
  }

  const loaderPath = fileURLToPath(new URL(`obsidian-plugin-webpack-loader${extname(fileURLToPath(import.meta.url))}`, import.meta.url));
  compiler.options.module.rules.push(...getWebpackFeatureRules({ cssLoaderPath, features, isProductionBuild, loaderPath, miniCssExtractLoaderPath }));

  if (features.framework !== 'vue') {
    return;
  }
  const unpluginVue = extractDefaultExportInterop(
    requireOptionalPeer({ feature: 'framework: \'vue\'', packageName: 'unplugin-vue', specifier: 'unplugin-vue/webpack' }) as UnpluginVueWebpackModule
  );
  unpluginVue().apply(compiler);
  // `process.env.NODE_ENV` is left out: webpack's `mode` defines it, and a second definition conflicts.
  const { 'process.env.NODE_ENV': _nodeEnv, ...vueFlags } = getFrameworkDefines({ framework: features.framework, isProductionBuild });
  new compiler.webpack.DefinePlugin(vueFlags).apply(compiler);
}

/**
 * Fills in the normalized webpack options the consumer left unset.
 *
 * Runs while the plugin is applied, which webpack does after normalizing the consumer's config and before
 * applying its own defaults, so an unset option still reads `undefined` here.
 *
 * @param options - The normalized webpack options, changed in place.
 * @param params - The build mode and runtime floor.
 */
function applyWebpackOptionDefaults(options: WebpackOptionsNormalized, params: ApplyWebpackOptionDefaultsOptions): void {
  const { mode, runtimeFloor = DEFAULT_OBSIDIAN_RUNTIME_FLOOR } = params;
  const isProductionBuild = mode === BuildMode.Production;
  options.mode ??= isProductionBuild ? 'production' : 'development';
  options.target ??= ['node', runtimeFloor];
  options.devtool ??= !isProductionBuild && 'inline-source-map';
  if (isProductionBuild) {
    applyWebpackMinimizeDefaults(options.optimization, loadWebpackMinimizerPlugin());
  }

  if (typeof options.entry === 'object' && Object.keys(options.entry).length === 1 && options.entry['main']?.import === undefined) {
    options.entry = { main: { import: [getObsidianPluginEntryPoint()] } };
  }

  options.output.path ??= getObsidianPluginDistFolder(mode);
  options.output.filename ??= ObsidianPluginRepoPaths.MainJs;
  options.output.library ??= { type: 'commonjs2' };
  options.output.asyncChunks ??= false;

  // Listed in full rather than with `'...'`, which would bring in the `node` condition of `target: 'node'`: export
  // Maps are matched in the package's key order, not this one's, so a package listing `node` before `browser` (Vue,
  // `fflate`) would hand over its Node build, which does not load on mobile.
  options.resolve.conditionNames ??= ['browser', 'webpack', isProductionBuild ? 'production' : 'development', 'module', 'import', 'require'];

  const userExternals = options.externals;
  options.externals = [obsidianPluginWebpackExternals, ...(Array.isArray(userExternals) ? userExternals : [userExternals])];
}

/**
 * Puts license comments a minimizer extracted into a `<file>.LICENSE.txt` back into the file they came from.
 *
 * Webpack's default minimizer moves every bundled dependency's license comment into a
 * `main.js.LICENSE.txt` beside `main.js`, which no Obsidian release ships, so the installed plugin would
 * carry code without the notices it is licensed under. Done after minification rather than by replacing
 * the minimizer, so it holds whichever minimizer the consumer or webpack picked.
 *
 * @param compilation - The compilation.
 * @param compiler - The compiler, for webpack's `sources` classes.
 */
function inlineExtractedLicenses(compilation: Compilation, compiler: Compiler): void {
  const LICENSE_SUFFIX = '.LICENSE.txt';
  for (const licenseAsset of compilation.getAssets()) {
    if (!licenseAsset.name.endsWith(LICENSE_SUFFIX)) {
      continue;
    }
    const sourceFileName = licenseAsset.name.slice(0, -LICENSE_SUFFIX.length);
    const sourceAsset = compilation.getAsset(sourceFileName);
    if (!sourceAsset) {
      continue;
    }
    const licenseFileName = licenseAsset.name.split('/').at(-1) ?? licenseAsset.name;
    const reference = `/*! For license information please see ${licenseFileName} */`;
    const source = sourceAsset.source.source().toString();
    const licenses = licenseAsset.source.source().toString().trimEnd();
    const updatedSource = source.includes(reference) ? source.replace(reference, () => licenses) : `${licenses}\n${source}`;
    compilation.updateAsset(sourceFileName, new compiler.webpack.sources.RawSource(updatedSource));
    compilation.deleteAsset(licenseAsset.name);
  }
}

/**
 * Moves every CSS asset of a compilation into `styles.css`.
 *
 * @param compilation - The compilation.
 * @param compiler - The compiler, for webpack's `sources` classes.
 */
function renameWebpackCssAssets(compilation: Compilation, compiler: Compiler): void {
  const cssAssets = compilation.getAssets()
    .filter((asset) => isCssFileName(asset.name))
    .map((asset) => ({ fileName: asset.name, source: asset.source.source().toString() }));
  const { fileNamesToRemove, stylesCss } = mergeCssAssets(cssAssets);
  if (stylesCss === undefined) {
    return;
  }
  for (const fileName of fileNamesToRemove) {
    compilation.deleteAsset(fileName);
  }
  compilation.emitAsset(ObsidianPluginRepoPaths.StylesCss, new compiler.webpack.sources.RawSource(stylesCss));
}
/* v8 ignore stop */
