---
title: Bundlers
description: Build an Obsidian plugin with esbuild, vite, rollup, webpack or parcel, each producing the same main.js, styles.css and manifest.json.
---

An Obsidian plugin ships three files: `main.js`, `styles.css` and `manifest.json`. Obsidian loads `main.js` as CommonJS, reads the stylesheet from `styles.css` and from nothing else, and supplies `obsidian`, `electron` and the CodeMirror and Lezer packages itself. The toolkit builds that layout with whichever bundler a plugin prefers. `esbuild` is the default and needs nothing extra; `vite`, rollup, `webpack` and parcel each have an adapter, and each is an optional peer dependency, so a plugin built with `esbuild` installs none of them.

Every adapter does the same things:

- builds `src/main.ts` into one CommonJS `main.js` in `dist/build`, or `dist/dev` for a development build, with every dynamic import inlined, because nothing loads a second chunk beside `main.js`;
- leaves `obsidian`, `electron`, the `@codemirror/*` and `@lezer/*` packages and the Node builtins (with or without `node:`) to `require()`, beside any externals of your own;
- puts every CSS file the bundler emits into one `styles.css`;
- empties the output folder before the first write and copies `manifest.json` beside the bundle;
- heads `main.js` with the generated-file banner, after minification so the minifier does not strip it;
- in a production build, minifies `main.js` [without shortening identifier names](#identifier-names), and keeps its lines [within a line limit](#line-limit), so the community directory's release scanner does not report it as packed;
- in a development build, writes an inline source map, deploys every rebuild into the vault named by `OBSIDIAN_CONFIG_FOLDER`, and [reloads it there](#reloading-a-development-build): by default by adding the `.hotreload` marker and enabling [Hot Reload] and the plugin, as the [development build](/obsidian-dev-toolkit/guides/cli-commands/#build-development-version) does.

Each adapter fills in only what your own configuration leaves unset, so anything you configure wins. TypeScript stays your choice of the bundler's own plugin or loader. A UI framework, the stylesheet pipeline and `WebAssembly` are [build features](#build-features), one set of options every adapter takes the same way.

## Runtime compatibility

The shared lint configuration checks shipped source against an explicit ECMAScript runtime floor with [eslint-plugin-es-x](https://eslint-community.github.io/eslint-plugin-es-x/). The default is `es2022`; set `runtimeFloor` to `es2020`, `es2021`, `es2022`, `es2023` or `es2024` in both `defineEslintConfigs({ runtimeFloor })` and your builder options when your deployment policy differs. Keep that value in one project module imported by both configurations. Tests and development scripts are exempt. Your later custom lint configuration can override individual checks when your plugin supplies its own polyfill.

This is a configurable policy, not a guarantee inferred from `minAppVersion`: desktop installer updates are independent of app updates, and mobile uses the operating system's WebView. The community's Electron 28 and iOS 16.6 figures are not a published universal minimum. The existing desktop metadata also records runnable Electron 21 installers. Verify the actual runtimes your plugin supports before raising the floor; changing the manifest alone does not upgrade their JavaScript engines. See [Obsidian's installer update guidance](https://obsidian.md/help/updates).

A syntax target cannot supply missing built-ins. Lint catches newer runtime features such as iterator helpers, `Set.union`, `Array.fromAsync` and `Promise.withResolvers`. Obsidian's `Array.findLastIndex` polyfill remains under `obsidianmd/no-unsupported-api`, which checks its `@since` version; `Array.findLast` and typed-array methods retain their runtime checks.

The `esbuild` builder derives its `target` from this floor, and `vite` derives `build.target`, preserving explicit consumer targets. The `webpack` adapter applies the floor to generated runtime syntax through `target: ['node', runtimeFloor]`; configure the TypeScript or `Babel` loader's target as well. With rollup, configure your TypeScript plugin's `compilerOptions.target` from the same value. With parcel, configure the target's `engines` in `customizeParcelOptions` for your supported browsers; the ECMAScript edition alone does not determine a browser version. No adapter installs runtime polyfills.

## Identifier names

A production build minifies whitespace and syntax but keeps every identifier's name. Microsoft Defender's real-time scan on Windows takes many times longer over a `main.js` whose names were shortened, and Obsidian opens two copies of it at startup: measured on a Windows 11 machine with one plugin, about 1000 ms of scanning per copy fully minified against about 70 ms with names kept, for a file 26% larger.

Each adapter gets there its own way, and each only when your configuration says nothing about the minifier:

- `esbuild` sets `minifyWhitespace` and `minifySyntax`, never `minifyIdentifiers`;
- `vite` hands `oxc` `{ codegen: true, compress: true, mangle: false }` as `build.rolldownOptions.output.minify`, unless you set `build.minify` or that option yourself;
- `webpack` minifies JavaScript with `terser`, through the `terserMinify` of `minimizer-webpack-plugin` (a dependency of `webpack` itself), with `webpack`'s default `compress` plus `mangle: false`, and keeps `webpack`'s default minimizer for the CSS and HTML it minifies, unless you set `optimization.minimizer` or `optimization.minimizeOptions.javascript`. From 5.114, `webpack`'s default JavaScript minifier is its own, which miscompiled code in its first weeks, some of it silently and some into a bundle that throws at runtime, so the adapter keeps the minifier `webpack` used before. If you set `optimization.minimizeOptions.javascript`, your options go to `webpack`'s own minifier;
- parcel minifies with its own `@parcel/optimizer-swc`, run with `mangle: false` in place of the JavaScript optimizers `@parcel/config-default` and your `.parcelrc` name; a `.terserrc` in the project is still read, and its `mangle` wins;
- rollup minifies nothing by itself, so pass `mangle: false` (or your minifier's equivalent) to your minifier plugin, such as `@rollup/plugin-terser`.

How much larger `main.js` gets depends on how much of it is library code that ships unminified. Measured on the toolkit's feature fixtures, in bytes:

| Fixture | `vite` before | `vite` after | `webpack` before | `webpack` after | parcel before | parcel after |
| --- | --- | --- | --- | --- | --- | --- |
| `Preact` | 11 311 | 11 449 | 11 870 | 12 688 | 11 588 | 16 536 |
| `Solid` | 10 115 | 16 772 | 11 601 | 19 135 | 10 119 | 22 081 |
| `Svelte` | 32 092 | 62 479 | 48 022 | 92 722 | 32 511 | 86 634 |
| `Vue` | 63 508 | 121 624 | 65 549 | 123 094 | 92 702 | 207 976 |
| `React` | 218 944 | 473 178 | 221 084 | 469 761 | 225 637 | 606 450 |

`React` 19 ships its production build unminified, so its names make up most of the growth. To shorten names anyway, configure the minifier yourself: `build.minify: true` with `vite`, your own `optimization.minimizer` with `webpack` (a `minimizer-webpack-plugin` with `minify: MinimizerPlugin.terserMinify` keeps `terser`), `{ "mangle": true }` in a `.terserrc` with parcel.

A bundle that grows past the [release file size limit](#release-file-size-limit) fails the build; it never falls back to shortened names on its own.

## Release file size limit

Obsidian Sync's Standard plan syncs no file over 5 MB, so a plugin whose `main.js` is larger never reaches the other devices of a user on that plan, and the community directory's release scanner warns about the release. Keeping names cost one plugin 42%: its `main.js` grew from 4.6 MB to 6.6 MB.

So every adapter fails a production build whose `main.js` or `styles.css` is larger than `releaseFileSizeLimitInBytes`, 5 × 1024 × 1024 bytes by default, counted as the scanner counts it. A release builds before it tags anything, so it stops too. The error names each file and its size. Make the bundle smaller first: take a large dependency's pre-minified build, replace it with a lighter one, or load it only where it is needed. Shortening names (see [Identifier names](#identifier-names); `minifyIdentifiers: true` through `customizeEsbuildOptions` with `esbuild`) is the last resort, since it brings back the longer Defender scan. Pass `releaseFileSizeLimitInBytes: false` to ship an over-limit file anyway, or a number for a different limit.

## Line limit

A minifier writes a whole bundle on a handful of lines. The community directory's release scanner warns about a `main.js` over 50 KB whose average line is over 20 000 characters, as "File is unusually packed", because deliberate packing hides code from review. Without a limit, a `React` plugin built with parcel was 225 KB on 6 lines, and `vite` came close to the bound.

So a production build keeps every line of `main.js` near `lineLimit` characters, 1000 by default, which every adapter takes. `esbuild` breaks its own output at that length. `oxc` (in `vite`), `swc` (in parcel) and `terser` (in `webpack`, or in a rollup minifier plugin) have no such option, so once the build is written the toolkit adds a line break after the first `,` or `;` past the limit on each long line, and changes nothing else. A line break there never changes what the code does, and a full parse keeps it out of strings, templates and regular expressions. A `main.js` that references a source map is left alone, because the map would no longer line up.

It costs one byte per line it adds: about 0.1%, or 220 bytes on the 225 KB `React` build. Pass `lineLimit: false` to leave the lines as the minifier wrote them.

## Mobile load check

A plugin whose top level reaches a Node builtin loads fine on desktop and dies on a phone before any of its code runs, with nothing but "failed to load" to go on. A dependency that opens with `const { randomFillSync } = require('crypto')` is enough: Obsidian mobile's `require` returns `undefined` for every Node builtin.

So every adapter loads a production `main.js` in a `node:vm` context shaped like Obsidian mobile before the build succeeds, and fails the build with the error and its leading stack frames when the top level throws there. In that context `require` returns `undefined` for a Node builtin and a permissive stand-in for `obsidian`, `electron` and the CodeMirror packages, `process` is renderer-shaped, and the globals a webview and Obsidian provide (`window`, `document`, `HTMLElement`, `localStorage`, `URL`, `TextEncoder`, `moment`, `createDiv`...) are present, while Node's own, such as `Buffer`, are not. Nothing is called, so code that reaches a Node builtin only inside a function, the shape a cross-platform plugin needs, passes.

Executing the bundle rather than scanning its text means it reports what really throws, whatever its spelling, and nothing that does not.

The check is skipped when `manifest.json` declares `"isDesktopOnly": true`, and for a development build. Pass `shouldCheckMobileLoad: false` only when it fails a plugin on a global a phone does have, and report that as a bug.

## esbuild

For local TypeScript breakpoints, [start Obsidian for debugging and attach to the development build](/obsidian-dev-toolkit/guides/debugging/).

```typescript
// scripts/build.ts
import { build } from '@mnaoumov/obsidian-dev-toolkit/bundlers/esbuild';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';

await wrapCliTask(() => build());
```

The default, documented on the [Commands page](/obsidian-dev-toolkit/guides/cli-commands/#build-production-version). It type-checks with `build:compile` first and handles TypeScript, `Sass` and `Svelte` itself.

`esbuild` builds ignore-list the shared `typescript-lib` debug logger, `monkey-around`, and `obsidian-lib`'s `MonkeyAroundComponent` in their source maps. DevTools can then skip these wrapper frames when choosing a console message's source link. Development builds retain their full source maps; production builds include a compact inline map covering only ignored regions, leaving your own code linked to the generated bundle. The trailing `/* nosourcemap */` marker keeps Obsidian from removing the inline map when debug mode is off. DevTools must have source maps and ignore listing enabled.

Pass additional regular expressions through `ignoreListSources` on `build()`, `dev()` or `buildObsidianPlugin()`. They match source paths with forward slashes and extend the shared defaults. Pass `ignoreListSources: false` to disable this feature. Explicitly configured external source maps remain external and retain their full mappings.

```typescript
import { build } from '@mnaoumov/obsidian-dev-toolkit/bundlers/esbuild';

await build({ ignoreListSources: [/\/src\/console-wrapper\.ts$/, /^webpack:\/\/eruda\//] });
```

## vite

```bash
npm install --save-dev vite
```

```typescript
// vite.config.ts
import { obsidianPluginVite } from '@mnaoumov/obsidian-dev-toolkit/bundlers/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [obsidianPluginVite()]
});
```

`vite build` is the production build and `vite build --watch` the development one; `--mode development` also makes a development build, and `obsidianPluginVite({ mode })` decides it outright. The plugin turns the build into a library build of `src/main.ts` (unless you set `build.lib`), sets `build.outDir`, puts every asset inline (`build.assetsInlineLimit`), minifies only in production and [keeps identifier names](#identifier-names), and turns off `build.emptyOutDir` because it empties the folder itself. It needs `vite` 8, which builds with rolldown.

## rollup

```bash
npm install --save-dev rollup rollup-plugin-esbuild rollup-plugin-css-only
```

<!-- snippet-check: skip rollup-plugin-css-only is a plugin's own dependency, not installed here. -->

```javascript
// rollup.config.mjs
import { obsidianPluginRollup } from '@mnaoumov/obsidian-dev-toolkit/bundlers/rollup';
import process from 'node:process';
import css from 'rollup-plugin-css-only';
import esbuild from 'rollup-plugin-esbuild';

export default {
  input: 'src/main.ts',
  output: { dir: process.env['ROLLUP_WATCH'] ? 'dist/dev' : 'dist/build' },
  plugins: [esbuild(), css(), obsidianPluginRollup()]
};
```

`rollup --config rollup.config.mjs` builds for production and adds `--watch` for development; `obsidianPluginRollup({ mode })` decides it outright. The rollup command line checks `input` and picks the output folder before any plugin runs, which is why the config names both; through rollup's JavaScript API the plugin fills in `input` and writes `main.js` itself, and either way an `output.file` or `output.dir` you set is kept and the dist folder follows it. rollup reads only JavaScript and minifies nothing by itself, so the TypeScript, CSS and minifier plugins are yours to pick: any CSS plugin that emits its CSS as an asset works, or the adapter compiles stylesheets itself with the [`styles` option](#build-features), and `@rollup/plugin-node-resolve` with `{ browser: true }` and `@rollup/plugin-commonjs` bring in dependencies from `node_modules`.

## webpack

```bash
npm install --save-dev webpack webpack-cli esbuild-loader css-loader mini-css-extract-plugin
```

```typescript
// webpack.config.ts
import { ObsidianPluginWebpackPlugin } from '@mnaoumov/obsidian-dev-toolkit/bundlers/webpack';
import MiniCssExtractPlugin from 'mini-css-extract-plugin';

export default {
  module: {
    rules: [
      { loader: 'esbuild-loader', test: /\.tsx?$/ },
      { test: /\.css$/, use: [MiniCssExtractPlugin.loader, 'css-loader'] }
    ]
  },
  plugins: [new ObsidianPluginWebpackPlugin(), new MiniCssExtractPlugin()],
  resolve: { extensions: ['.ts', '.tsx', '.js'] }
};
```

`webpack` builds for production and `webpack --watch` (or `mode: 'development'`) for development; `new ObsidianPluginWebpackPlugin({ mode })` decides it outright. Unless you set them, the plugin fills in `entry`, `mode`, `output.path`, `output.filename`, a `commonjs2` library, `output.asyncChunks: false`, `target: ['node', 'es2022']` (using your `runtimeFloor` when supplied) with the browser's export conditions and never `node`, so a package hands over its browser build even when its `exports` lists `node` first, and `devtool`. It also puts license comments the minimizer extracted into `main.js.LICENSE.txt` back into `main.js`, since no Obsidian release ships that file.

The TypeScript step in both examples is esbuild-based on purpose: `@rollup/plugin-typescript` and `ts-loader` call TypeScript's JavaScript API, which TypeScript 7 no longer has, so with the TypeScript `npm` installs today they fail before reading a file.

## parcel

```bash
npm install --save-dev @parcel/core @parcel/plugin @parcel/config-default
```

```typescript
// scripts/build.ts
import { build } from '@mnaoumov/obsidian-dev-toolkit/bundlers/parcel';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';

await wrapCliTask(() => build());
```

```typescript
// scripts/dev.ts
import { dev } from '@mnaoumov/obsidian-dev-toolkit/bundlers/parcel';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';

await wrapCliTask(() => dev());
```

The same `build()` and `dev()` the `esbuild` builder has, running parcel through its JavaScript API: `build:compile` first when the project has it, since parcel strips types without checking them. `Parcel` takes no `external` list and no output file name, so the build writes a `.parcelrc` of its own into `.parcel-cache/obsidian-dev-toolkit/`, with a resolver that leaves Obsidian's modules external, a namer for `styles.css`, a transformer that keeps dynamic imports inside `main.js`, one that puts each helper parcel injects (such as `_ts_decorate` for a TypeScript decorator) before the code that calls it, since parcel 2.16 otherwise emits it at the end of the bundle, and an optimizer that adds the banner and lets parcel's runtime reach the `require` Obsidian passes in. The resolver resolves every other module the way parcel's default resolver does, but with the browser's export conditions and never `node`, so a package that lists its Node build first (`Vue` does) still hands over its browser build, which is smaller and loads on mobile. The build is scope-hoisted, so it is tree-shaken, and a production build wraps the bundle in a function before minifying it, so the minifier can drop the top-level bindings nothing uses, then minifies it [keeping identifier names](#identifier-names). That configuration extends your own `.parcelrc` when the project has one, so every transformer you configured still applies, and `@parcel/config-default` otherwise. `customizeParcelOptions` edits the options handed to parcel before the build runs.

The build takes your plugin's folder for parcel's project root, whichever package manager you use, or the root of the workspace the plugin belongs to: the folder of the nearest lockfile, when its `package.json` has `workspaces` or it holds a `pnpm-workspace.yaml`. `Parcel` run on its own takes the folder of the nearest `yarn.lock`, `package-lock.json` or `pnpm-lock.yaml` instead and does not know `bun.lock`, so a `bun` project below a folder with another project's lockfile gets that folder, and its build hangs or fails to resolve a package. `customizeParcelOptions` can still replace the `inputFS` option that does this.

A dependency that exposes its modules only through the `exports` field needs parcel's package exports switched on, in `package.json`:

```json
{
  "@parcel/resolver-default": {
    "packageExports": true
  }
}
```

## Build features

Every adapter takes the same feature options beside its own: `build({ framework: 'react' })` for `esbuild` and parcel, `obsidianPluginVite({ framework: 'react' })`, `obsidianPluginRollup({ framework: 'react' })` and `new ObsidianPluginWebpackPlugin({ framework: 'react' })` for the others. Each is off unless set, and each needs a package or two that the toolkit does not install for you, because a plugin without the feature should not pay for it. The toolkit loads those packages from your project, so a missing one fails the build with the exact `npm install` command. Switching bundler keeps the options and the packages, since every adapter compiles a feature with the same code.

| Option | What it does | Install |
| --- | --- | --- |
| `framework: 'react'` | JSX with `React`'s automatic runtime | `react react-dom` |
| `framework: 'preact'` | JSX with `Preact`'s automatic runtime | `preact` |
| `framework: 'solid'` | JSX compiled by `babel-preset-solid` | `solid-js @babel/core babel-preset-solid` |
| `framework: 'svelte'` | `.svelte` components and `.svelte.ts` / `.svelte.js` modules, styles injected by the component | `svelte` |
| `framework: 'vue'` | `.vue` single-file components, through `unplugin-vue` | `vue unplugin-vue`, and on parcel `@parcel/transformer-vue` |
| `styles: { postcss: true }` | every stylesheet through your `postcss.config.*` | your `PostCSS` plugins |
| `styles: { tailwind: true }` | every stylesheet through `Tailwind CSS` 4 | `tailwindcss @tailwindcss/postcss` |
| `styles: { cssModules: true }` | `*.module.css` scoped, its import giving the scoped class names | nothing |
| `wasm: true` | `import bytes from './module.wasm'` gives the module's bytes, inlined into `main.js` | nothing |

Any `framework` also defines `process.env.NODE_ENV` as `"production"` or `"development"`, and for `Vue` its three feature flags, so a production plugin bundles the framework's production build. Obsidian's renderer has no `process.env.NODE_ENV` of its own, and a library build (`vite`'s, parcel's) leaves it alone.

### Inline browser workers

Set `workers: true` on any adapter, then import a `*.worker.ts` or `*.worker.js` file with the `?worker-source` suffix. The import is a string containing the worker and its bundled dependencies. Add `@mnaoumov/obsidian-dev-toolkit/types/workers` to `compilerOptions.types` for the import declaration. The worker is bundled for the browser with `esbuild`, independently of the plugin's UI framework transforms; it cannot import Obsidian or Node modules. WASM imports inside the worker are inlined as bytes automatically. Changes to bundled worker dependencies trigger a rebuild in watch mode.

<!-- snippet-check: skip The worker entry is a file supplied by the consuming plugin. -->

```ts
import type { Plugin } from 'obsidian';

import source from './compute.worker.ts?worker-source';

export function startWorker(plugin: Plugin): Worker {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const worker = new Worker(url);
  plugin.register(() => {
    worker.terminate();
    URL.revokeObjectURL(url);
  });
  return worker;
}
```

The build embeds readable JavaScript source inside `main.js`, without base64-encoding executable code or emitting a worker file that the plugin installer would omit. The caller owns the worker and its Blob URL: terminate the worker and revoke the URL on unload, and release them earlier when the work finishes. A worker runs in its own global scope and receives data through messages; it has no access to the vault, the DOM or the plugin's variables. Put CPU-heavy pure computation there and pass the inputs from the plugin.

Use `wasm: true` for WASM imported by the plugin itself: `import bytes from './module.wasm'` returns a `Uint8Array` for `WebAssembly.instantiate(bytes)`, without an additional installed file. Binary data still increases `main.js` size; inlining is packaging, not compression. Large optional datasets should be downloaded with explicit consent and integrity verification instead of added to every plugin install.

### tsconfig presets

The JSX settings live in tsconfig presets the toolkit ships, so the type checker and every TypeScript loader read the same ones. Extend the one for your framework beside your own base:

```json
{
  "extends": ["@tsconfig/strictest", "@mnaoumov/obsidian-dev-toolkit/tsconfig/react.json"]
}
```

There is one per framework: `react.json` and `preact.json` (`jsx: react-jsx` and the import source), `solid.json` (`jsx: preserve`, `jsxImportSource: solid-js`, since `Babel` compiles the JSX), `vue.json` (`jsx: preserve`, `jsxImportSource: vue`) and `svelte.json` (`isolatedModules` and `verbatimModuleSyntax`, which `Svelte`'s TypeScript needs). On rollup and `webpack` this is also what compiles `React` and `Preact` JSX: `rollup-plugin-esbuild` and `esbuild-loader` read the preset.

The types of stylesheet imports (a plain one for its side effect, a CSS module for its class names) and of a `.wasm` import ship too. Name the ones you use in `compilerOptions.types`:

```json
{
  "compilerOptions": {
    "types": ["@mnaoumov/obsidian-dev-toolkit/types/styles", "@mnaoumov/obsidian-dev-toolkit/types/wasm"]
  }
}
```

### Examples

```typescript
// scripts/build.ts: a Svelte plugin styled with Tailwind, built with esbuild.
import { build } from '@mnaoumov/obsidian-dev-toolkit/bundlers/esbuild';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';

await wrapCliTask(() => build({ framework: 'svelte', styles: { tailwind: true } }));
```

```css
/* src/styles.css, imported from src/main.ts */
@import "tailwindcss/theme.css";
@import "tailwindcss/utilities.css";
```

```typescript
// vite.config.ts: a Vue plugin with CSS modules and a WebAssembly module.
import { obsidianPluginVite } from '@mnaoumov/obsidian-dev-toolkit/bundlers/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [obsidianPluginVite({ framework: 'vue', styles: { cssModules: true }, wasm: true })]
});
```

<!-- snippet-check: skip The types of @rollup/plugin-commonjs declare its default export in CommonJS form, so a type-checked ES module sees no call signature; rollup loads it correctly. -->

```javascript
// rollup.config.mjs: a Solid plugin with PostCSS. With `styles`, the adapter compiles every stylesheet itself.
import commonjs from '@rollup/plugin-commonjs';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { obsidianPluginRollup } from '@mnaoumov/obsidian-dev-toolkit/bundlers/rollup';
import process from 'node:process';
import esbuild from 'rollup-plugin-esbuild';

export default {
  input: 'src/main.ts',
  output: { dir: process.env['ROLLUP_WATCH'] ? 'dist/dev' : 'dist/build' },
  plugins: [
    obsidianPluginRollup({ framework: 'solid', styles: { postcss: true } }),
    esbuild(),
    nodeResolve({ browser: true, extensions: ['.mjs', '.js', '.json', '.ts', '.tsx'] }),
    commonjs()
  ]
};
```

```typescript
// webpack.config.ts: a React plugin with CSS modules.
import { ObsidianPluginWebpackPlugin } from '@mnaoumov/obsidian-dev-toolkit/bundlers/webpack';

export default {
  module: {
    rules: [{ loader: 'esbuild-loader', test: /\.[jt]sx?$/ }]
  },
  plugins: [new ObsidianPluginWebpackPlugin({ framework: 'react', styles: { cssModules: true } })],
  resolve: { extensions: ['.ts', '.tsx', '.js'] }
};
```

### What each bundler does with them

- **`esbuild`** sets `jsx` and `jsxImportSource` for `React` and `Preact`, runs a `Solid` plugin, adds `unplugin-vue/esbuild` for `Vue`, and compiles `Svelte` as it always has. Stylesheets keep going through its `Sass` plugin, which now runs `PostCSS` and `Tailwind` on what `Sass` produced; `cssModules` loads `*.module.css` (and `.module.scss`) with `esbuild`'s own `local-css` loader. `wasm` uses `esbuild`'s `binary` loader.
- **`vite`** sets `oxc.jsx` for `React` and `Preact`, adds `unplugin-vue/vite` for `Vue`, and compiles `Solid` and `Svelte` in a plugin of its own. `postcss` and `tailwind` set `css.postcss` unless you set it. `Vite` scopes `*.module.css` itself, whatever `cssModules` says.
- **rollup** sets its `jsx` option for `React` and `Preact` (the TypeScript plugin reads the preset), adds `unplugin-vue/rollup` for `Vue`, and compiles `Solid` and `Svelte` in a plugin of its own. With `styles` set, the adapter compiles every stylesheet itself and emits it into `styles.css`, so leave rollup's CSS plugin out; `styles: {}` compiles plain CSS. It also replaces `process.env.NODE_ENV` in the bundled code, since rollup has no `define`.
- **`webpack`** adds rules that run the toolkit's own loader for `Solid`, `Svelte` and `.wasm`, and applies `unplugin-vue/webpack` for `Vue`, with a rule that strips the types of a `<script lang="ts">` block. With `styles` set, it adds the one stylesheet rule (the toolkit's loader for `PostCSS` and `Tailwind`, then `css-loader`, scoping `*.module.css` only with `cssModules`, then `mini-css-extract-plugin`) and applies `mini-css-extract-plugin` unless your config does, so leave your own `.css` rule out and install `css-loader` and `mini-css-extract-plugin`. `Webpack`'s `mode` defines `process.env.NODE_ENV`.
- **parcel** gets pipelines in the generated `.parcelrc`: one transformer of the toolkit's compiles JSX for `React`, `Preact` and `Solid` (parcel reads the JSX runtime from `tsconfig.json` without following its `extends`), `Svelte`, `.wasm`, and with `postcss` or `tailwind` every stylesheet, in place of parcel's own `PostCSS` step. `Parcel` compiles `Vue` with `@parcel/transformer-vue` and scopes `*.module.css` itself. `Svelte` and the frameworks' runtimes are reached through `exports`, so switch `packageExports` on as shown in the [parcel section](#parcel).

## Reloading a development build

Every adapter takes `reload` beside its other options, and it decides what happens after each development rebuild has been copied into the vault named by `OBSIDIAN_CONFIG_FOLDER`:

| `reload` | What happens after each rebuild |
| --- | --- |
| `'hot-reload-plugin'` (the default) | The build writes the `.hotreload` marker, and `npm run dev` opens the vault in an Obsidian instance it owns and closes with it, with [Hot Reload] and the plugin installed and enabled there. Hot Reload then reloads the plugin whenever its files change. |
| `'obsidian-cli'` | `obsidian plugin:reload` reloads the plugin in the Obsidian you already have open, through the [Obsidian CLI](https://help.obsidian.md/cli). No Hot Reload, no second instance. A plugin the vault has not seen yet is enabled on its first build. |
| `false` | The build is copied into the vault, and nothing reloads it. |

`'hot-reload-plugin'` drives the Obsidian instance it owns through [obsidian-integration-testing], an optional peer dependency the toolkit loads only when that reload runs. So a project that keeps the default and sets `OBSIDIAN_CONFIG_FOLDER` installs it beside its bundler (`npm install --save-dev obsidian-integration-testing`), and a development build without it fails with that command in its message. A production build, a project with no `OBSIDIAN_CONFIG_FOLDER`, and the other two `reload` values do not need it.

```typescript
// scripts/dev.ts
import { dev } from '@mnaoumov/obsidian-dev-toolkit/bundlers/esbuild';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';

await wrapCliTask(() => dev({ reload: 'obsidian-cli' }));
```

The same option is `obsidianPluginVite({ reload: 'obsidian-cli' })`, `obsidianPluginRollup({ reload: 'obsidian-cli' })` and `new ObsidianPluginWebpackPlugin({ reload: 'obsidian-cli' })`, and parcel's `dev({ reload: 'obsidian-cli' })`.

`'obsidian-cli'` needs Obsidian 1.12 or later, running, with **Settings → General → Command line interface** turned on so that `obsidian` is on `PATH`. The CLI names the vault by its folder name, which is the folder that holds `OBSIDIAN_CONFIG_FOLDER`. The CLI reports a failure in its output while exiting with code 0, so the adapter reads the output: an unknown vault, a CLI that is not installed, or any `Error:` it prints fails that rebuild with the message and how to turn the CLI on.

### Without `OBSIDIAN_CONFIG_FOLDER`

The key can live in the project's `.env` file, and the plugin's committed `.env.example` [must name it](/obsidian-dev-toolkit/guides/cli-commands/#the-envexample-check).

With no `OBSIDIAN_CONFIG_FOLDER` (and no `obsidianConfigFolder` option), the adapter reads the vault list of the desktop Obsidian from its `obsidian.json`: `%APPDATA%\obsidian` on Windows, `~/Library/Application Support/obsidian` on macOS, and `$XDG_CONFIG_HOME/obsidian` (or `~/.config/obsidian`), then the Flatpak and Snap locations, on Linux.

- `'obsidian-cli'` deploys into the vault the running Obsidian has open, into its `.obsidian` folder. When no vault is open, or several are, the rebuild fails, listing every vault Obsidian knows with the open ones marked, and asks for `OBSIDIAN_CONFIG_FOLDER`. It does not guess between two open vaults, since deploying a build into the wrong one is worse than asking.
- `'hot-reload-plugin'` and `false` skip the deployment, as before, but now warn on every rebuild, with the same vault list, instead of skipping silently. They do not default to the open vault: `'hot-reload-plugin'` opens its vault in an Obsidian instance of its own, and `false` would write into a vault nobody named.

`readObsidianVaultRegistry()` from `@mnaoumov/obsidian-dev-toolkit/obsidian-vault-registry` returns that list, most recently opened first, for a script of your own.

## How the adapters are tested

One fixture plugin, `test-fixtures/obsidian-plugin` in this repository, is built with every bundler by `npm run test:integration`, in production and, for the adapters that take a `mode`, in development. Each `main.js` is then loaded the way Obsidian's own plugin loader does, as the body of `function (require, module, exports)` with a bare `module`, and the plugin class is constructed and its `onload` run. CI runs it on every push.

`npm run test:integration:obsidian` then loads the same builds in a real Obsidian, through [obsidian-integration-testing]: each one is installed into an empty vault and enabled, its command must be registered and run, a Node builtin must come through Electron's `require`, and its `styles.css` must apply while the plugin is enabled and go away once it is disabled. It needs a desktop Obsidian installed, which CI does not have, so it runs locally.

`npm run test:integration:obsidian:android` runs the same checks in Obsidian Mobile on an Android emulator, through the harness's Appium transport. Mobile has no Node builtins, so there the command is registered but not run: a plugin that reaches a builtin has to check the platform first, whichever bundler built it. It needs the Android SDK, an `obsidian_test` emulator with Obsidian installed, and Appium, so it also runs locally only.

Each build feature has a fixture of its own in `test-fixtures/features/`: one per framework, one with `PostCSS`, `Tailwind` and a CSS module together, and one with a `WebAssembly` module. Every bundler builds each of them, in production and, where it can, in development, and each `main.js` runs in a DOM: the framework's component renders its text, the CSS module's scoped class name is in `styles.css` beside `Tailwind`'s utility, and the `WebAssembly` module answers.

[Hot Reload]: https://github.com/pjeby/hot-reload
[obsidian-integration-testing]: https://mnaoumov.dev/obsidian-integration-testing/
