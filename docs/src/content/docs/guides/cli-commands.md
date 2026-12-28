---
title: Commands
description: The Obsidian plugin builder, the development build with hot reload, the plugin release, the community directory check, and the Obsidian-aware lint and format commands.
---

`@mnaoumov/obsidian-dev-toolkit` adds the commands only an Obsidian plugin needs to the generic ones of `@mnaoumov/typescript-dev-toolkit`. Each is a function, identified by its import subpath, that a script in your `scripts/` folder calls:

```typescript
import { build } from '@mnaoumov/obsidian-dev-toolkit/bundlers/esbuild';

await build();
```

The generic commands (clean, compile, spellcheck, find over-exposed declarations, the test runners, the branch gate and the `npm` publish) are documented on the [TypeScript Dev Toolkit commands page](https://mnaoumov.dev/typescript-dev-toolkit/guides/cli-commands/), together with how to wire a command into an `npm` script, how to switch a command off with an environment variable, and why every command skips what `.gitignore` skips. A plugin calls them from `@mnaoumov/typescript-dev-toolkit` directly.

## Start Obsidian for debugging

Run `npx start-obsidian-for-debugging` to start desktop Obsidian with its renderer's remote debugging endpoint on port `9222`, which any IDE or DevTools client can attach to. It waits until the endpoint answers and reports itself as Obsidian, and fails, rather than claiming success, when an Obsidian that was already running took the request. `--port=<number>` changes the port, `--executable=<path>` names the Obsidian executable, and arguments after `--` go to Obsidian unchanged. It does not build, enable or attach anything. See [Debugging plugins](/obsidian-dev-toolkit/guides/debugging/) for the whole workflow.

## Generate a VS Code debugger configuration

Run `npx generate-vscode-debug-config` in a plugin project to create `.vscode/launch.json` for VS Code's built-in browser debugger. It reads the `npm` package name used by `esbuild`'s development source maps and refuses to overwrite existing settings. Pass `--port=9333` to change the default renderer port of `9222`. See [Debugging in VS Code](/obsidian-dev-toolkit/guides/debugging-vscode/) for attaching and diagnosing unbound breakpoints.

## Build Production Version

```typescript
import { build } from '@mnaoumov/obsidian-dev-toolkit/bundlers/esbuild';
```

Runs `build:compile`, then bundles the plugin with `esbuild` into the `dist/build` folder: `main.js`, `styles.css` when the plugin has styles, and a copy of `manifest.json`. The bundle is one CommonJS `main.js`, loaded both by Electron on desktop and by a bare WebView on a phone, so its banner shims the few globals the second one lacks.

To build with `vite`, rollup, `webpack` or parcel instead, see [Bundlers](/obsidian-dev-toolkit/guides/bundlers/): each has an adapter producing the same output.

`build` takes `customEsbuildPlugins` to add `esbuild` plugins and `customizeEsbuildOptions` to edit the `esbuild` options before the build runs. `buildObsidianPlugin` is the same build with the mode as a parameter (`BuildMode.Production` or `BuildMode.Development`), returning a `CliTaskResult` instead of throwing.

## Build Development Version

```typescript
import { dev } from '@mnaoumov/obsidian-dev-toolkit/bundlers/esbuild';
```

Compiles the development version of your plugin into the `dist/dev` folder and keeps rebuilding it on every change. Set `OBSIDIAN_CONFIG_FOLDER` to the configuration folder of the vault you develop in (e.g. `path/to/my/vault/.obsidian`), either as an environment variable or in a `.env` file, or pass `obsidianConfigFolder`. Every rebuild is then copied into that vault's `plugins/<plugin-id>/` folder.

The `.env` file is yours alone, so `git` must ignore it. Name the key for the next person who clones the plugin in a committed `.env.example`, which [`lint` checks](#the-envexample-check):

```sh
# The `.obsidian` folder of a vault: a development build copies the plugin there. Optional.
# OBSIDIAN_CONFIG_FOLDER=path/to/my/vault/.obsidian
```

On the first rebuild it launches a dedicated Obsidian instance on that vault and, through it, installs the [Hot Reload] plugin from the official community store if it is not already installed, enables it if it is disabled, and enables your plugin, so [Hot Reload] refreshes your plugin on every rebuild.

## Deploy to an Android Device

```sh
npx deploy-to-device --vault=/sdcard/Documents/MyVault
```

Pushes a build to Obsidian Mobile on an Android phone connected over `adb`, to try it by hand on the phone. It copies every file of `dist/build` into the vault's `.obsidian/plugins/<plugin-id>/` folder on the device, adds the plugin to the vault's enabled plugins, and restarts Obsidian on that vault, so the new build is the one running. Obsidian Mobile has no command line and runs no [Hot Reload], so a restart is how the build is reloaded there; the enabled plugins are edited while Obsidian is stopped, so it cannot write its own list over the edit.

It needs `adb` on `PATH` (the Android SDK platform tools) and a phone with USB debugging on. The vault must be one Obsidian has opened on the phone, in shared storage: a vault in Obsidian's app-private storage is out of `adb`'s reach. Community plugins must be turned on in that vault, or Obsidian loads none of them.

| Flag | Effect |
| --- | --- |
| `--vault=<folder>` | The vault folder on the device. Falls back to the `OBSIDIAN_DEVICE_VAULT_PATH` environment variable. Required. |
| `--device=<id>` | The device to deploy to, as `adb devices` lists it. Without it, the one attached device is used, and the command fails when there are none or several. |
| `--dist=<folder>` | The build folder, relative to the project root, e.g. `dist/dev`. Defaults to `dist/build`. |
| `--app-id=<id>` | The Android application id of Obsidian. Defaults to `md.obsidian`. |
| `--no-restart` | Pushes the build only. It runs once Obsidian is restarted by hand, and a new plugin is not enabled. |

The same is the `deployToDevice` function (`@mnaoumov/obsidian-dev-toolkit/device-deployment`), for a script that builds and deploys in one step:

```typescript
import { build } from '@mnaoumov/obsidian-dev-toolkit/bundlers/esbuild';
import { deployToDevice } from '@mnaoumov/obsidian-dev-toolkit/device-deployment';

await build();
await deployToDevice({ deviceVaultPath: '/sdcard/Documents/MyVault' });
```

## Check Against the Community Directory

```sh
npx check-plugin --scanner
```

Checks the plugin the way the community directory does, so a finding that would get a submission rejected or a release delisted shows up on your own machine first. Without flags it checks `manifest.json`, `versions.json` and, when `dist/build` exists, the release assets in it. It exits `1` on any error and prints warnings without failing.

The manifest, `versions.json` and asset rules are those of [`obsidianmd/obsidian-workflows`](https://github.com/obsidianmd/obsidian-workflows), the action the directory team points to as matching its scanner, with its rule ids and its `strict: true` severities: an ID or name holding `obsidian` or `plugin`, a description over 250 characters or naming Obsidian, a placeholder or email in `author`, a non-HTTPS URL, a version that is not semver, `main.js` or `manifest.json` missing from the release. On top of these are the submission bot's own rules: an ID of lowercase letters, digits, dashes and underscores only, and a release tag equal to `manifest.json`'s `version`, with no `v` prefix, since that tag is how the directory finds the release. As in the action, an ID the directory already lists for the plugin's repository is exempt from the banned-word rule, since a listed ID can never change; the directory's `community-plugins.json` is read only when that rule fires.

One more warning, `versions-missing-manifest-version`, comes from [`obsidian-plugin-validator`](https://github.com/philpalmieri/obsidian-plugin-validator) rather than the action: `versions.json` has no entry for `manifest.json`'s `version`, which is what a hand bump that skipped `versions.json` leaves behind. It is not reported for `manifest-beta.json`, which never gets an entry.

Two `versions.json` errors come from [`obsidian-plugin-dev-kit`](https://github.com/Dimagious/obsidian-plugin-dev-kit), re-implemented: `versions-min-app-version-mismatch`, when the entry for `manifest.json`'s `version` differs from its `minAppVersion` (not checked for `manifest-beta.json`), and `versions-min-app-version-decreasing`, for each entry whose minimum app version is lower than that of an older plugin version. Obsidian installs the newest plugin version an older app can run, so a lower mapping on a newer version hands that app a build that needs a newer one.

Two errors come from the same validator's `lib/check-manifest.mjs`: `repository-license-missing` and `repository-readme-missing`, a project root with no `LICENSE` (`LICENSE.md` and `LICENSE.txt` count too, in any case) or no `README.md`. The community directory requires both in every plugin repository, and the `LICENSE` lint only runs on a file that is there. `validatePluginRelease` takes `shouldCheckRepositoryFiles: false` to skip them.

Two more errors come from [`obsidian-plugin-dev-kit`](https://github.com/Dimagious/obsidian-plugin-dev-kit)'s version rules: `package-version-mismatch` and `package-lock-version-mismatch`, a `package.json` `version`, or a `package-lock.json` root `version` or `packages[""].version`, that differs from the manifest's. The release bumps them all together, and the tag is the manifest version, so a difference means one was edited by hand and the tag no longer names the package that was built. A pre-release package version is compared with `manifest-beta.json` when it exists, since a pre-release leaves `manifest.json` on the last stable version. A file or field that is absent is not checked.

`--scanner` also runs the scanner's own `ESLint` and `Stylelint` rulesets, by running `obsidianmd/obsidian-workflows` itself on your machine: its bundled action is downloaded once into `node_modules/.cache`, then run in its pull-request mode with the scanner lint and `strict` on and the build off. So the answer is the scanner's, not a copy of its rules that could drift. The action installs the scanner's linters into a temporary folder on each run, which takes a few minutes, and needs network access. A finding it reports that your own `npm run lint` does not, such as an `eslint-disable` comment naming a rule from a plugin the scanner does not load, is a finding the directory reports too.

| Flag | Effect |
| --- | --- |
| `--tag=<tag>` | Checks this release tag against `manifest.json`. In `GitHub Actions` it defaults to the pushed tag (`GITHUB_REF`). |
| `--dist=<folder>` | The folder holding the release assets, relative to the project root. Defaults to `dist/build`. |
| `--require-assets` | Fails when the asset folder does not exist, instead of skipping the asset checks. |
| `--scanner` | Also runs the scanner's `ESLint` and `Stylelint` rulesets, through `obsidianmd/obsidian-workflows`. |
| `--api-version` | Derives an API version floor from the plugin's source and compares it with `manifest.json`'s `minAppVersion`. Requires the plugin's typed `ESLint` configuration. |
| `--scanner-version=<tag>` | The `obsidianmd/obsidian-workflows` release to run. Defaults to the one this package was tested with. |
| `--no-strict` | Reports the scanner's policy findings as warnings, as the action does without `strict`. |
| `--repository=<owner/repo>` | The plugin's repository, for the scanner's `authorUrl` check. In `GitHub Actions` it defaults to `GITHUB_REPOSITORY`. |

[Version Management](#version-management) runs the same manifest, tag and asset checks by itself, and stops the release on an error before it is tagged. The checks are also the `validatePluginRelease` function (`@mnaoumov/obsidian-dev-toolkit/plugin-release-checks`), and the scanner run is `runScannerCheck` (`@mnaoumov/obsidian-dev-toolkit/plugin-scanner-check`).

### Keep `@mnaoumov/obsidian-lib` at or Above the Toolkit's Floor

`check-plugin` fails (`obsidian-lib-below-floor`) when the `@mnaoumov/obsidian-lib` your build bundles is older than the floor this toolkit declares, and the release runs the same check before it starts, so a plugin cannot ship that bundle. The floor is `15.0.0` today: below it, a `data.json` that cannot be read (locked by a sync tool or an antivirus, access denied, a busy vault) is taken for a missing one, so a plugin can save its defaults over the user's settings. The floor rises when a later `obsidian-lib` fixes a defect of that weight.

The version is read from `package-lock.json` (`node_modules/@mnaoumov/obsidian-lib`), or, without one, from `node_modules/@mnaoumov/obsidian-lib/package.json`. A plugin with neither does not use `obsidian-lib` and passes. The fix is `npm update @mnaoumov/obsidian-lib`, or `npm install @mnaoumov/obsidian-lib@^15.0.0` when the range in `package.json` stops below the floor. The same check is `validateProjectObsidianLibFloor` (`@mnaoumov/obsidian-dev-toolkit/obsidian-lib-floor`), and the floor itself is `OBSIDIAN_LIB_FLOOR` there.

### Keep the Workflow Pins on the Installed Release

`check-plugin` also compares every `uses:` line in `.github/workflows` that calls one of this toolkit's [reusable workflows](/obsidian-dev-toolkit/guides/ci-and-release/) with the `@mnaoumov/obsidian-dev-toolkit` version you install, read from `package-lock.json` (or, without one, from an exact, `^` or `~` version in `package.json`). The workflows run the toolkit's own commands from your `node_modules`, so a pin left at an older release runs an older workflow against newer commands and misses every fix made to the workflow since. It reads no network:

- `workflow-pin-version-mismatch` (error): a pin names another release. A tag pin (`@13.0.0`) is compared directly; a commit SHA pin (`@<sha> # 13.0.0`) through the version in its comment.
- `workflow-pin-not-release` (error): a pin is neither a release tag nor a full commit SHA, such as `@main`, so the workflow changes under the plugin.
- `workflow-pin-comment-missing` (warning): a SHA pin has no `# <version>` comment, so it cannot be compared.
- `workflow-pin-toolkit-version-unknown` (error): a workflow calls the toolkit, but no installed version can be read.

```sh
npx update-workflow-pins
```

Moves every pin to the installed version, and prints each changed line. A tag pin gets the new tag; a SHA pin gets the commit of the new release's tag, looked up with `git ls-remote`, and the version in its comment. Other lines, comments and line endings are kept, and nothing is committed. A release workflow of the toolkit is tagged with every release, so a pin on the installed version always exists. Run it after `npm install` moves the toolkit, and commit the two together.

| Flag | Effect |
| --- | --- |
| `--version=<version>` | Moves the pins to this release instead of the installed one. |
| `--dry-run` | Prints the changes without writing them. |

The same are `validateProjectWorkflowPins` and `updateWorkflowPins` (`@mnaoumov/obsidian-dev-toolkit/workflow-pins`). The check is not one of the community directory checks, so a release does not run it.

### Let the Release Start the Docs Site Build

The [release workflow](/obsidian-dev-toolkit/guides/ci-and-release/#release) publishes with `GITHUB_TOKEN`, which starts no other workflow, so its `pages` job starts the Pages workflow itself, and that needs `actions: write` from the caller. `check-plugin` warns (`release-pages-permission`) for each job calling `obsidian-plugin-release.yml` whose permissions, its own or else the workflow's, do not grant `actions: write` (or `write-all`), when `.github/workflows` holds the workflow the job would start: its `pages-workflow` input, by default `build-pages.yml`. A job that sets `pages-workflow` to an empty string is not checked. Without the grant every release leaves the docs site on the previous version. The warning does not fail the command. The same check is `validateProjectReleasePagesPermission` (`@mnaoumov/obsidian-dev-toolkit/release-pages-permission`).

### Keep the Build Script on the Toolkit Build

The community directory rebuilds `main.js` from your tagged commit with the first of the `build`, `build:plugin` and `compile` scripts that `package.json` defines, and compares it with the released file. So `check-plugin` warns when that script does not run this toolkit's production build, because a hand-written script there can produce other bytes than the ones you release. The script passes when it runs a script file that calls `build()` from `@mnaoumov/obsidian-dev-toolkit/bundlers/<bundler>`, such as `node scripts/build.ts`, or runs `vite`, rollup or `webpack` with a config file that uses the toolkit's adapter. A script that runs another `npm` script (`npm run build:plugin`) is followed. A watch or development build (`--watch`, `-w`, `--mode development`) does not pass. It also warns when none of the three scripts exists. Both findings are warnings, so the command still exits `0`. The same check is `validateProjectBuildScript` (`@mnaoumov/obsidian-dev-toolkit/plugin-build-script-check`).

### Check That the Committed Tree Builds the Same `main.js`

The build script being right is half of it; the other half is that the tagged commit alone produces your bytes. `assertObsidianPluginReproducibleBuild` (`@mnaoumov/obsidian-dev-toolkit/plugin-reproducible-build`) builds the working tree, then extracts `git archive HEAD` into a temporary folder, reaches your `node_modules` from there through a junction, builds it again with `NODE_PRESERVE_SYMLINKS=1`, and requires `dist/build/main.js` and `dist/build/styles.css` (when the build writes one) to match byte for byte. A difference names the file, the first differing byte and the likely causes: a file the build reads that `git` does not hold, an uncommitted change, or an absolute path of this machine in the output.

```typescript
// scripts/check-reproducible.ts
import { assertObsidianPluginReproducibleBuild } from '@mnaoumov/obsidian-dev-toolkit/plugin-reproducible-build';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';
import process from 'node:process';

await wrapCliTask(() =>
  assertObsidianPluginReproducibleBuild({
    shouldBuildWorkingTree: !process.argv.includes('--no-build')
  })
);
```

The template ships this file as `scripts/check/check-reproducible.ts`; run it as `"check:reproducible": "node scripts/check/check-reproducible.ts"`. `--no-build` compares the output the last build left, for a run straight after the gate. Pass `distFolder` when your build writes elsewhere, `buildCommand` when it is not `npm run build`, or `outputPaths` to compare other files. Commit first: an uncommitted change is the most common difference, and the error lists the uncommitted files.

The `esbuild` adapter sets `preserveSymlinks` while `NODE_PRESERVE_SYMLINKS` is `1`, so a bundle's `// node_modules/...` comments and source map paths stay the copy's own rather than the project's real folder. The `vite`, rollup, `webpack` and parcel adapters do not yet, so a build with one of them that is not minified can report such a path as a difference. The check is not part of `npm run release`: it builds the plugin twice, and a production build of the toolkit already carries no path of the build machine.

### Check the API Version Floor

Run `npx check-plugin --api-version` before a release to compare your declared `minAppVersion` with the highest version required by an unguarded API use. It runs only `obsidianmd/no-unsupported-api` from your typed `ESLint` configuration, overriding its minimum to `0.0.0`, and prints the comparison and source locations. An insufficient manifest fails the command; a higher manifest gets advice that it could be lowered after reviewing other requirements. Recognized `requireApiVersion()` guards retain the upstream rule's behavior. Inline lint suppressions are disabled for this analysis, and neither the manifest nor `versions.json` is rewritten.

The default scan covers JavaScript and TypeScript files under `src/`, excluding `*.test.*`, `*.spec.*` and declaration files, and respects your `ESLint` ignores. A missing configuration, parse failure, empty scan or unrecognized report fails the command. No detected versioned API usage means no floor could be derived; it does not mean every Obsidian version works. The result covers only APIs and guards the upstream rule recognizes in the scanned source and installed Obsidian declarations. Dependencies, computed API access, unsupported guard shapes, runtime features and other compatibility requirements still need review. This optional check is separate from the automatic manifest, tag and asset release guards.

For a different source layout, call `analyzePluginApiVersion({ files: ['lib/**/*.ts'] })` from `@mnaoumov/obsidian-dev-toolkit/plugin-api-version-check`. The returned report includes `minAppVersion`, `requiredMinAppVersion` (undefined when no versioned use was detected), `hasErrors`, `summary` and `apiUsages`.

Stable manifest versions must contain only digits and dots: a suffix such as `-beta.1` fails the release check. Prerelease versions belong in `manifest-beta.json`, which `validatePluginRelease({ manifestFile: 'manifest-beta.json' })` accepts. The lower-level `validatePluginManifest` checks the manifest schema for either channel; `validatePluginRelease` also enforces the stable channel's numeric version requirement.

## Lint, Lint Markdown and Format

```typescript
import { format } from '@mnaoumov/obsidian-dev-toolkit/formatters/dprint';
import { lint } from '@mnaoumov/obsidian-dev-toolkit/linters/eslint';
import { lint as lintMarkdown } from '@mnaoumov/obsidian-dev-toolkit/linters/markdownlint';
```

The generic `ESLint`, `markdownlint` and `dprint` commands, with one difference: a project that has no configuration of its own gets this package's template copied in (`eslint.config.mts`, `.markdownlint-cli2.mjs`, `dprint.json`), which builds on the Obsidian layer of the shared configuration rather than the generic one. They take the same options as the generic commands, such as `{ shouldFix: true }`.

The `dprint.json` template sets `"useBraces": "always"`, so `dprint` keeps the braces the shared `ESLint` `curly` rule requires, and `"importDeclaration.sortNamedImports": "maintain"`, so `ESLint` alone orders named imports by their local aliases. Without them, `lint:fix` adds braces or reorders imports, `format` undoes it, and `lint` fails again. The formatter reads a project's own `dprint.json` as given, so a project created from an older template adds both settings by hand.

The Obsidian layer of the `ESLint` configuration is `defineEslintConfigs` (`@mnaoumov/obsidian-dev-toolkit/linters/eslint-config`): the generic configuration plus `eslint-plugin-obsidianmd`'s recommended rules, the Node-builtins exemption for `src/**/desktop-*.ts`, the integration-test rules, and lint rules for `manifest.json`, `LICENSE` and the workflows in `.github/workflows/`. Its own rules are registered under `obsidian-dev-toolkit`, so a disable comment names one as `obsidian-dev-toolkit/<rule>`. `obsidian-dev-toolkit/no-raw-notice` reports a notice built with `new Notice(...)`, which hides one second after the mouse leaves it and whose time runs in a hidden window, so it can vanish unread: show it with `pluginNoticeComponent.showNotice()`, or with `showAutoHideNotice()` from `@mnaoumov/obsidian-lib/auto-hide-notice` where there is no plugin at hand. `obsidian-dev-toolkit/no-hand-made-notice-button` reports a button built by hand in a notice (`createEl('button')` or `new ButtonComponent(...)` in the content of `showNotice`, `showAutoHideNotice`, `showNoticeAfterDelay` or `new Notice`), because such buttons touch each other and a long label is cut off: pass them through the `buttons` option of `@mnaoumov/obsidian-lib`'s `PluginNoticeComponent.showNotice`, or append the row of its `createNoticeButtons`. A workflow is read as plain text and parsed as YAML by the rule itself: `obsidian-dev-toolkit/pages-deploy-own-job` reports a job that runs `actions/deploy-pages` beside `actions/upload-pages-artifact`, where the deploy can look for the `github-pages` artifact before `GitHub` lists it and fail with `No artifacts named "github-pages" were found`, and a re-run then fails on two artifacts of that name. Move the deploy step to a job of its own with `needs: <upload job>`, as `GitHub`'s starter Pages workflow does. `obsidian-dev-toolkit/no-dispatch-input-on-other-triggers` reports a job that calls a reusable workflow and passes a value built from `inputs` (or `github.event.inputs`) to one of its `boolean` or `number` inputs, when the workflow also has a trigger other than `workflow_dispatch` and `workflow_call`: on that trigger (a tag push, a published release) `inputs` is empty, so the input gets an empty string and `GitHub` refuses the run before it starts (`Unexpected value ''`), and a guarded value (`inputs.dry-run == true`, `|| false`) starts but runs with a value nobody chose. Run such a workflow from `workflow_dispatch` only, and give the other trigger a workflow of its own. A `string` input is left alone, since it accepts the empty string. The input types of this package's reusable workflows are known to the rule, a local `./.github/workflows/<name>.yml` is read from disk, and a call to any other workflow is not checked. `obsidian-dev-toolkit/docs-build-in-ci` reports a step that runs `docs:build` when no workflow builds the documentation site on a branch push or a pull request, because the site is then first built after a release. Add a `ci.yml` that calls [`obsidian-plugin-ci.yml`](/obsidian-dev-toolkit/guides/ci-and-release/#ci), which builds the site after the gate unless it is called with `docs-site: false`, or run `docs:build` in a step of your own CI. `obsidian-dev-toolkit/release-runs-integration-tests` reports a job that cuts a release on CI (it calls [`obsidian-plugin-release.yml`](/obsidian-dev-toolkit/guides/ci-and-release/#release-on-ci) with `bump`) and leaves out the command of an integration suite `src/` has, because the workflow runs no integration suite by default and the release is then green with nothing tested in a real Obsidian. A `*.desktop.integration.test.ts` suite needs `integration-command`, a `*.android.integration.test.ts` one needs `android-integration-command`, and a `*.cross-platform.integration.test.ts` one needs both. To leave a command out on purpose, state why in a comment of the workflow: `# No android-integration-command: <reason>`. The `markdownlint` layer is `obsidianMarkdownlintCli2Config` (`@mnaoumov/obsidian-dev-toolkit/linters/markdownlint-cli2-config`).

`eslint-plugin-obsidianmd` builds the core half of its recommended rules from the `ESLint` it resolves from its own folder. When `npm` nests an older `ESLint` major under it than the one the project runs, the core rules only the newer major recommends (such as `preserve-caught-error`) are silently left out of every lint. So `defineEslintConfigs` compares the two majors when it loads and warns on a mismatch. The fix it names is an `overrides` entry in `package.json`, `"eslint": "$eslint"`, followed by `npm install`; `npm dedupe` cannot move it.

### The .env.example check

After `ESLint` passes, `lint` checks how the project handles its `.env` file, with `@mnaoumov/typescript-dev-toolkit` 17.0.0 or later: `.gitignore` must cover `.env`, and a committed `.env.example` must name every key the project's code reads, each under a comment. In a plugin (a project with a `manifest.json` and a `src/main.ts`), it must also name `OBSIDIAN_CONFIG_FOLDER`, which the [development build](#build-development-version) reads although no code of the plugin does. A commented-out line counts.

If another tool of yours reads a key the check cannot see, or your repository holds code that is not yours, say so through `envExample`. It adds to the plugin's own settings and does not replace them:

```typescript
import { lint } from '@mnaoumov/obsidian-dev-toolkit/linters/eslint';

await lint({
  envExample: {
    additionalKeys: { MY_KEY: 'read by my deploy script' },
    ignoredPaths: ['vendor/**']
  }
});
```

Code inside an `.obsidian` folder is ignored already. `ENV_EXAMPLE=0` switches the whole check off.

### Lint CSS for Theme Tokens Only

`obsidianTokenOnlyStylelintConfig` (`@mnaoumov/obsidian-dev-toolkit/linters/stylelint-config`) is an opt-in `stylelint` configuration that keeps a plugin's CSS on the theme's variables, so the plugin follows whatever theme the user runs:

- No hex colors, no named colors (`red`), and no `rgb()`, `rgba()`, `hsl()`, `hsla()` or `hwb()`. A color comes from a variable such as `var(--text-normal)`, or from `color-mix()` over variables.
- No `!important`.
- No `px` on `width`, `height`, `inline-size`, `block-size` and their `min-` / `max-` forms.
- Color, background, border, outline, shadow, font, `line-height`, `fill`, `stroke`, `gap`, padding, margin and `border-radius` values are made of `var()`, `calc()` over `var()`s and plain numbers, `color-mix()` over `var()`s, and the keywords `0`, `auto`, `inherit`, `transparent`, `currentColor` and `none`. A `var()` fallback is another `var()` or one of those keywords, so `var(--x, 12px)` fails. Borders and outlines also take a line style, and shadows take `inset`.
- `z-index` is a variable, such as Obsidian's `--layer-*`, or a single digit for stacking inside one component.

A fixed size the plugin really needs gets a name: declare it once as a custom property on the component (`--my-cover-width: 64px`) and write `width: var(--my-cover-width)`. The value list does not check custom property declarations, so the raw number lives in one place.

The toolkit does not run `stylelint` for you. Install it (`npm install --save-dev stylelint`), then add a `stylelint.config.mjs`:

```js
import { obsidianTokenOnlyStylelintConfig } from '@mnaoumov/obsidian-dev-toolkit/linters/stylelint-config';

export default obsidianTokenOnlyStylelintConfig;
```

and lint with `npx stylelint "src/**/*.css" styles.css`. To combine it with a standard configuration, spread its `rules` into yours.

The configuration is adapted from the one in [`@insurgently/obsidian-ui`](https://www.npmjs.com/package/@insurgently/obsidian-ui) (MIT).

## Version Management

```typescript
import {
  parseVersionArguments,
  updateVersion
} from '@mnaoumov/obsidian-dev-toolkit/version';
```

Releases the plugin. It is the [generic release](https://mnaoumov.dev/typescript-dev-toolkit/guides/cli-commands/#release) (the clean-repo check, the branch gate, the version bump, the changelog, the commit, the tag, the push and the `GitHub` release) plus what only a plugin has:

- **`manifest.json` and `versions.json`.** The new version is written into `manifest.json`, with `minAppVersion` set to the latest public Obsidian version the desktop app can run, and a new `versions.json` entry maps the release to that minimum. Older compatibility entries are preserved, and an existing entry for the new version is never overwritten: the release stops before any file is edited, since a released entry stays as it is. Requiring the latest public version is deliberate support policy: a plugin never carries the burden of supporting older Obsidian versions. The version is read from the feed the desktop app updates from (its public `latestVersion`, never the insider build), not from `GitHub`'s latest release, which can be a mobile-only one no desktop user can install. If the feed cannot be read, or carries no valid public version, the release stops before any file is edited rather than keeping a stale minimum. Use `--min-app-version` to set the minimum explicitly, or `--api-version` to stop the release when the source analysis detects an unguarded API newer than the minimum.
- **Pre-releases.** A pre-release version (`prepatch`, `preminor`, `premajor` or `prerelease`, which number it `x.y.z-beta.n`, or an explicit `x.y.z-suffix`) goes to a `manifest-beta.json` copied from `manifest.json`, and `manifest.json` and `versions.json` are left alone, so the release installs through [BRAT](https://community.obsidian.md/plugins/obsidian42-brat) without reaching users of the stable release. The next stable release deletes `manifest-beta.json`.
- **The release assets.** The updated manifest is copied into `dist/build` as `manifest.json`: `manifest.json` for a stable release, `manifest-beta.json` for a pre-release, because BRAT reads the `manifest.json` release asset and ignores `manifest-beta.json` in the repository. Every file in `dist/build` is attached to the `GitHub` release, instead of the `npm pack` tarball a library attaches.
- **The demo vault.** A plugin with a `demo-vault/` folder gets it archived and attached to the release. See [Demo Vault](/obsidian-dev-toolkit/guides/demo-vault/).
- **The community directory checks.** `manifest.json` and `versions.json` are checked before anything runs, and the tag and the assets in `dist/build` once the version is bumped, before the release commit, with the rules of [Check Against the Community Directory](#check-against-the-community-directory). An error stops the release before it is tagged; a pre-release skips the tag check.
- **No features in a deprecated plugin.** When `manifest.json` `description` starts with `Deprecated:`, the plugin keeps only the notice pointing at its successor, so the release stops before it runs (`deprecated-plugin-feat-release`) when a first-parent commit since the last tag is a `feat` commit. The trim that removes every feature is a breaking `feat!:` (or carries a `BREAKING CHANGE:` footer) and passes, and so does every `fix`, `chore` or other release, so dependency and security fixes that keep the notice building still ship. The same check is `validateProjectDeprecatedPluginRelease` (`@mnaoumov/obsidian-dev-toolkit/deprecated-plugin-release`).
- **Publish before push.** Obsidian reads a plugin's version from `manifest.json` on the default branch and downloads the assets of the release whose tag equals it, so the branch must not name a release that is not public yet. The plugin release therefore turns on the generic `shouldPublishBeforePush`: after the release commit and tag are made locally, it checks that `manifest.json` (`manifest-beta.json` for a pre-release) and `dist/build/manifest.json` both carry the tag's version, prepares the assets, pushes only the tag to `origin`, creates the `GitHub` release and verifies it is published with every asset, and only then pushes the commit to the branch, without force. A failure before that last push leaves the remote branch untouched. Pass `shouldPublishBeforePush: false` to `updateVersion` for the older order, which pushes the branch first.

For the script to be able to publish releases in your repository, your `GitHub` token needs `Read and write permissions` in `Settings > Actions > General`.

A plugin's `scripts/version.ts` parses its flags with `parseVersionArguments`:

```typescript
import {
  parseVersionArguments,
  updateVersion
} from '@mnaoumov/obsidian-dev-toolkit/version';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';
import process from 'node:process';

const [, , ...$arguments] = process.argv;
const { options, versionUpdateType } = parseVersionArguments($arguments);
await wrapCliTask(() => updateVersion(versionUpdateType, options));
```

Wire it into `package.json` as the `release` script, `"release": "node scripts/version.ts"`. Do not name it `version`: `npm` runs a `version` script as a lifecycle hook of `npm version`, so the release preflight of `@mnaoumov/typescript-dev-toolkit` 14 and later refuses a `package.json` that still has one.

It accepts every flag of the generic release, plus the plugin flags below. When invoking via `npm run`, separate the flags with `--`, e.g. `npm run release -- patch --no-changelog-editing`:

| Flag | Effect |
| --- | --- |
| `--min-app-version=<x.y.z>` | Writes this `minAppVersion` into `manifest.json` and the new `versions.json` entry, instead of the latest public Obsidian desktop version, which is then not fetched. It is the explicit opt-out from the latest-public policy. With `--api-version`, a value below the detected floor fails before compatibility files are edited. |
| `--api-version` | Runs the typed API analysis described above and stops the release when the detected floor is above the minimum. It never changes the minimum, and never lowers it below the latest public version. Analysis failures stop the update. Ignored for pre-releases, as is `--min-app-version`. |
| `--no-demo-vault` | Skips archiving the demo vault for this release. |
| `--no-release-checks` | Skips the community directory checks, the [`obsidian-lib` floor check](#keep-mnaoumovobsidian-lib-at-or-above-the-toolkits-floor) and the deprecated-plugin `feat` check. |
| `--no-performance-tests` | Skips the plugin's desktop performance suites. By default, a release on a machine with a desktop Obsidian runs `npm run test:integration:desktop:performance` once the gate has built the plugin and before the release commit and tag, and stops when it fails. It is skipped, with a line saying why, on CI (`GITHUB_ACTIONS=true` or a set `CI`), where no desktop Obsidian is found, and where the plugin has no such script or no `*.desktop-performance.integration.test.ts` file under `src/`. |
| `--no-github-description` | Leaves the `GitHub` repository description alone. By default, once the release is published, it is set from the released `manifest.json` `description` with `gh repo edit --description`, and left alone when it already says that. A failure there is a warning naming the `gh repo edit` line to run, never a failed release. |

The corresponding options of `updateVersion` are `minAppVersion`, `shouldCheckApiVersion` (default `false`), `shouldArchiveDemoVault`, `shouldRunReleaseChecks` and `shouldSyncGitHubDescription`. API analysis uses the same source layout, typed `ESLint` setup and coverage limits as `check-plugin --api-version`; it cannot prove compatibility with older runtimes or dependencies. The generic branch gate runs before compatibility files are updated, so an unsupported API lint failure may require first raising the manifest or guarding the API.

[Hot Reload]: https://community.obsidian.md/plugins/hot-reload
