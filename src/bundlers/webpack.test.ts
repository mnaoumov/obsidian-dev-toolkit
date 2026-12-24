import type { WebpackPluginInstance } from 'webpack';

import { parse } from 'acorn';
import { createRequire } from 'node:module';
import {
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { BuildMode } from './obsidian-plugin-build.ts';
import {
  applyWebpackMinimizeDefaults,
  asWebpackMinimizerPluginClass,
  getWebpackBuildMode,
  getWebpackFeatureRules,
  loadWebpackMinimizerPlugin,
  obsidianPluginWebpackExternals,
  ObsidianPluginWebpackPlugin
} from './webpack.ts';

interface MinifiedCode {
  readonly code: string;
}

type Minify = (input: Readonly<Record<string, string>>, sourceMap: undefined, options: object) => Promise<MinifiedCode>;

// What a lowered `r ??= b` is, which webpack 5.114's own minifier compresses into the invalid `r??r=b` at ES2020.
const LOWERED_NULLISH_ASSIGNMENT = 'function f(b){var r=null;r!=null?r:r=b;return r}f();';

class FakeMinimizerPlugin implements WebpackPluginInstance {
  public readonly options: object;

  public constructor(options: object) {
    this.options = options;
  }

  public static readonly terserMinify = (): void => {
    // A stand-in.
  };

  public apply(): void {
    // A stand-in.
  }
}

async function minify(minifyFunction: Minify, options: object): Promise<string> {
  const { code } = await minifyFunction({ 'main.js': LOWERED_NULLISH_ASSIGNMENT }, undefined, options);
  return code;
}

const RULE_PATHS = {
  cssLoaderPath: '/css-loader.js',
  loaderPath: '/obsidian-plugin-webpack-loader.mjs',
  miniCssExtractLoaderPath: '/mini-css-extract-loader.js'
};

describe('webpack', () => {
  type OptimizationOptions = Parameters<typeof applyWebpackMinimizeDefaults>[0];

  it('adds no rule without features', () => {
    expect(getWebpackFeatureRules({ ...RULE_PATHS, features: { framework: 'react' }, isProductionBuild: true })).toEqual([]);
  });

  it('compiles Solid JSX before the TypeScript loader', () => {
    expect(getWebpackFeatureRules({ ...RULE_PATHS, features: { framework: 'solid' }, isProductionBuild: true })).toEqual([
      { enforce: 'pre', test: /\.[jt]sx$/iu, use: [{ loader: '/obsidian-plugin-webpack-loader.mjs', options: { isProductionBuild: true, kind: 'jsx' } }] }
    ]);
  });

  it('compiles Svelte components and modules', () => {
    const rules = getWebpackFeatureRules({ ...RULE_PATHS, features: { framework: 'svelte' }, isProductionBuild: false });
    expect(rules.map((rule) => [rule.enforce, (rule.test as RegExp).source])).toEqual([
      [undefined, String.raw`\.svelte$`],
      ['pre', String.raw`\.svelte\.[cm]?[jt]s$`]
    ]);
  });

  it('strips the types of a Vue component\'s script block after unplugin-vue', () => {
    const [rule] = getWebpackFeatureRules({ ...RULE_PATHS, features: { framework: 'vue' }, isProductionBuild: true });
    expect(rule?.enforce).toBe('post');
    const test = rule?.test as RegExp;
    expect(test.test(`/_virtual_/src/${encodeURIComponent('A.vue?vue&type=script&setup=true&lang.ts')}`)).toBe(true);
    expect(test.test('/src/a.ts')).toBe(false);
  });

  it('loads `.wasm` as JavaScript', () => {
    expect(getWebpackFeatureRules({ ...RULE_PATHS, features: { wasm: true }, isProductionBuild: true })).toEqual([
      { test: /\.wasm$/iu, type: 'javascript/auto', use: [{ loader: '/obsidian-plugin-webpack-loader.mjs', options: { isProductionBuild: true, kind: 'wasm' } }] }
    ]);
  });

  it('extracts plain CSS without PostCSS or scoping', () => {
    expect(getWebpackFeatureRules({ ...RULE_PATHS, features: { styles: {} }, isProductionBuild: true })).toEqual([
      {
        test: /\.p?css$/iu,
        use: ['/mini-css-extract-loader.js', { loader: '/css-loader.js', options: { importLoaders: 1, modules: false } }]
      }
    ]);
  });

  it('scopes CSS modules and runs PostCSS when asked', () => {
    const styles = { cssModules: true, postcss: true };
    expect(getWebpackFeatureRules({ ...RULE_PATHS, features: { styles }, isProductionBuild: false })).toEqual([
      {
        test: /\.p?css$/iu,
        use: [
          '/mini-css-extract-loader.js',
          { loader: '/css-loader.js', options: { importLoaders: 1, modules: { auto: true, namedExport: false } } },
          { loader: '/obsidian-plugin-webpack-loader.mjs', options: { isProductionBuild: false, kind: 'stylesheet', styles } }
        ]
      }
    ]);
  });

  it('creates a plugin', () => {
    expect(new ObsidianPluginWebpackPlugin()).toBeInstanceOf(ObsidianPluginWebpackPlugin);
  });

  it.each(
    [
      [{ watch: false }, BuildMode.Production],
      [{ mode: 'production', watch: true }, BuildMode.Development],
      [{ mode: 'development', watch: false }, BuildMode.Development]
    ] as const
  )('decides the build mode of %o', (options, expected) => {
    expect(getWebpackBuildMode(options)).toBe(expected);
  });

  it('leaves Obsidian\'s modules to require()', () => {
    const callback = vi.fn();
    obsidianPluginWebpackExternals({ request: '@codemirror/view' }, callback);
    expect(callback).toHaveBeenCalledWith(null, 'commonjs2 @codemirror/view');
  });

  it('bundles everything else', () => {
    const callback = vi.fn();
    obsidianPluginWebpackExternals({ request: 'fflate' }, callback);
    obsidianPluginWebpackExternals({}, callback);
    expect(callback).toHaveBeenCalledTimes(2);
    expect(callback).toHaveBeenNthCalledWith(1);
    expect(callback).toHaveBeenNthCalledWith(2);
  });

  it('minifies with terser, keeping identifier names, when nothing about the JavaScript minimizer was configured', () => {
    const optimization: OptimizationOptions = { minimizeOptions: { css: false } };
    applyWebpackMinimizeDefaults(optimization, FakeMinimizerPlugin);
    expect(optimization.minimizeOptions).toEqual({ css: false, javascript: false });
    expect(optimization.minimizer).toEqual([
      new FakeMinimizerPlugin({ minify: FakeMinimizerPlugin.terserMinify, minimizerOptions: { compress: { passes: 2 }, mangle: false } }),
      '...'
    ]);
  });

  it('falls back to webpack\'s own minifier, capped at ES2017, without minimizer-webpack-plugin', () => {
    const unset: OptimizationOptions = {};
    applyWebpackMinimizeDefaults(unset, null);
    expect(unset).toEqual({ minimizeOptions: { javascript: { compress: { passes: 2 }, ecma: 2017, mangle: false } } });
  });

  it('loads minimizer-webpack-plugin through webpack, and its terser writes a valid bundle from a lowered `??=`', async () => {
    const minimizerPlugin = loadWebpackMinimizerPlugin();
    if (minimizerPlugin === null) {
      throw new Error('minimizer-webpack-plugin was not loaded.');
    }
    const code = await minify(minimizerPlugin.terserMinify as Minify, { compress: { passes: 2 }, ecma: 2020, mangle: false });
    expect(() => parse(code, { ecmaVersion: 'latest' })).not.toThrow();
  });

  it.each([
    [{ terserMinify: (): number => 0 }],
    [(): number => 0]
  ])('refuses %o as the minimizer-webpack-plugin class', (value: unknown) => {
    expect(() => asWebpackMinimizerPluginClass(value)).toThrow(TypeError);
  });

  it('loads nothing from a folder without webpack', () => {
    expect(loadWebpackMinimizerPlugin(import.meta.dirname.slice(0, 3))).toBeNull();
  });

  it('gives webpack\'s own minifier, in the fallback, options it writes a valid bundle with from a lowered `??=`', async () => {
    const unset: OptimizationOptions = {};
    applyWebpackMinimizeDefaults(unset, null);
    const javascriptOptions = unset.minimizeOptions?.javascript;
    if (typeof javascriptOptions !== 'object') {
      throw new TypeError('applyWebpackMinimizeDefaults set no JavaScript minimizer options.');
    }
    const code = await minify(createRequire(import.meta.url)('webpack/lib/javascript/jsMinify') as Minify, javascriptOptions);
    expect(() => parse(code, { ecmaVersion: 'latest' })).not.toThrow();
  });

  // The control: when this starts failing, webpack fixed this miscompile, and whether its own minifier has settled
  // Enough to drop the terser default is worth asking again.
  it('needs terser: webpack\'s own minifier at ES2020 writes an invalid bundle from a lowered `??=`', async () => {
    const code = await minify(createRequire(import.meta.url)('webpack/lib/javascript/jsMinify') as Minify, { compress: { passes: 2 }, ecma: 2020, mangle: false });
    expect(() => parse(code, { ecmaVersion: 'latest' })).toThrow();
  });

  it.each([
    [{ minimizer: [] }],
    [{ minimizeOptions: { javascript: false as const } }],
    [{ minimizeOptions: { javascript: { mangle: true } } }]
  ])('leaves the JavaScript minimizer of %o alone', (optimization: OptimizationOptions) => {
    const before = structuredClone(optimization);
    applyWebpackMinimizeDefaults(optimization, FakeMinimizerPlugin);
    expect(optimization).toEqual(before);
  });
});
