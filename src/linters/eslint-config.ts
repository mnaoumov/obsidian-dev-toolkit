/**
 * @file
 *
 * The shared ESLint configuration for Obsidian plugins.
 *
 * It is the generic configuration of `@mnaoumov/typescript-dev-toolkit` plus the Obsidian layers alone:
 * `eslint-plugin-obsidianmd`'s recommended rules, the root `manifest.json` and `LICENSE`, the Node-builtins exemptions
 * of desktop-only modules and tests, the integration-test rules and the Obsidian in-house rules.
 */

/* v8 ignore start -- Declarative ESLint rule/plugin configuration; correctness is verified by running ESLint, not unit tests. */

import type { DefineEslintConfigsOptions as GenericDefineEslintConfigsOptions } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-config';
import type { Linter } from 'eslint';

import {
  createDefaultEslintConfigContext,
  EslintConfigContext,
  getEslintCoreConfigs,
  getGlobalIgnoreConfigs,
  getTypeScriptEslintConfigs
} from '@mnaoumov/typescript-dev-toolkit/linters/eslint-config';
import { join } from '@mnaoumov/typescript-lib/path';
// eslint-disable-next-line import-x/no-rename-default -- The default export name `plugin` is too confusing.
import obsidianmd from 'eslint-plugin-obsidianmd';
import {
  defineConfig,
  globalIgnores
} from 'eslint/config';

import type { ObsidianRuntimeFloor } from '../obsidian-runtime.ts';

import { ObsidianPluginRepoPaths } from '../obsidian-plugin-repo-paths.ts';
import { jsonPlugin } from './eslint-rules/manifest-helpers.ts';
import { obsidianDevToolkitPlugin } from './eslint-rules/obsidian-dev-toolkit-plugin.ts';
import { warnOnEslintMajorMismatch } from './obsidianmd-eslint-nesting.ts';
import { moveRestrictedImportsToCoreRule } from './obsidianmd-restricted-imports.ts';
import { stripOwnedRuleCustomMessageEntries } from './obsidianmd-rule-custom-message.ts';
import {
  getRuntimeCompatibilityConfig,
  getRuntimeDependentRuleOverrides
} from './runtime-compatibility.ts';

/**
 * Options for the Obsidian ESLint configuration.
 */
export interface DefineEslintConfigsOptions extends GenericDefineEslintConfigsOptions {
  /**
   * The ECMAScript edition available in the oldest supported runtime.
   *
   * @default `es2022`
   */
  readonly runtimeFloor?: ObsidianRuntimeFloor;
}
// eslint-disable-next-line unicorn/prefer-export-from -- Re-exported so a plugin's `scripts/eslint-config.ts` keeps importing both from here.
export { EslintConfigContext };

/*
 * The minimum Obsidian installer that still receives app updates and works is 1.1.9, which ships Electron
 * 21.3.3 and runs Node 16.16.0. Shipped source must therefore avoid Node APIs unavailable in that version.
 * ECMAScript builtins use the separately configurable runtime floor. Tests and scripts are dev-only and exempt.
 *
 * Source of truth: `obsidian-integration-testing/metadata.json` — the newest release carrying the field
 * (1.13.1) declares `minRunnableInstallerVersion: "1.1.9"`, and that installer's `runtimeVersions` gives the
 * Electron and Node versions above. Re-derive from there rather than editing this number by hand.
 */
const MINIMUM_NODE_VERSION = '>=16.16.0';

const DEMO_VAULT_ASSETS_FOLDER = join(ObsidianPluginRepoPaths.DemoVault, '_assets');
const DEMO_VAULT_SCRIPTS_FOLDER = join(DEMO_VAULT_ASSETS_FOLDER, 'CodeScriptToolkit');

/**
 * The demo vault's own setup code: the startup script `Demo Vault Helper` points `CodeScript Toolkit` at, and the
 * helpers the demo notes' buttons call. The plugin writes and maintains both, so they take the source-file rules like
 * `src/` does. Every other script in a vault is left alone: `CodeScript Toolkit`'s vault shows unusual module and
 * `require` styles on purpose, and a linter that "fixed" them would break the lesson.
 */
const DEMO_VAULT_SETUP_FILES = ['demoSetup.ts', 'startup.ts'].map((fileName) => join(DEMO_VAULT_SCRIPTS_FOLDER, fileName));

/**
 * A plugin's translation files, where `obsidian-dev-toolkit/no-split-sentence-locale-keys` runs: `part1` is an ordinary
 * key anywhere else.
 */
const SPLIT_SENTENCE_LOCALE_FILES = '**/i18n/locales/**/*.{cjs,cts,js,mjs,mts,ts}';

// The repository's own GitHub Actions workflows; a reusable workflow lives in the same folder.
const GITHUB_WORKFLOW_FILES = '.github/workflows/*.{yaml,yml}';

/**
 * Build ESLint configurations.
 *
 * This function builds the ESLint configurations of an Obsidian plugin: the generic configuration of
 * `@mnaoumov/typescript-dev-toolkit` plus the Obsidian layers.
 *
 * @param options - The parameters for defining ESLint configurations.
 * @returns The ESLint configurations.
 */
export function defineEslintConfigs(options: DefineEslintConfigsOptions = {}): Linter.Config[] {
  // A nested ESLint of another major silently drops core rules from `obsidianmd.configs.recommended`.
  warnOnEslintMajorMismatch();

  const context = createDefaultEslintConfigContext();
  // Before `editContext`, so a project can take them out again. Without this they match no config object at all.
  context.sourceFiles.push(...DEMO_VAULT_SETUP_FILES);

  if (options.editContext) {
    options.editContext(context);
  }

  const customConfigs = options.customConfigs?.(context) ?? [];

  return defineConfig(
    ...getGlobalIgnoreConfigs(),
    // Obsidianmd configs run first so our stricter rules override their relaxed defaults
    ...getObsidianLintConfigs(context),
    ...getTypeScriptEslintConfigs({ context, minimumNodeVersion: options.minimumNodeVersion ?? MINIMUM_NODE_VERSION }),
    {
      ...getRuntimeCompatibilityConfig(options.runtimeFloor),
      files: context.sourceFiles,
      ignores: [...context.testFiles, ...context.scriptFiles]
    },
    {
      files: context.sourceFiles,
      ignores: [...context.testFiles, ...context.scriptFiles],
      rules: getRuntimeDependentRuleOverrides(options.runtimeFloor)
    },
    ...getObsidianOverrideConfigs(context),
    ...getNodeBuiltinsConfigs(context),
    ...getIntegrationTestConfigs(context),
    ...getManifestConfigs(),
    ...getLicenseConfigs(),
    ...getGitHubWorkflowConfigs(),
    ...getDemoVaultSetupConfigs(),
    ...customConfigs,
    ...getDemoVaultSetupUnignoreConfigs()
  );
}

function getDemoVaultSetupConfigs(): Linter.Config[] {
  return defineConfig([
    {
      files: DEMO_VAULT_SETUP_FILES,
      rules: {
        /*
         * The nearest `package.json` of these files is the repository's, or the vault's own where the vault installs
         * packages for its example scripts. Neither lists what they import: `CodeScript Toolkit` serves `obsidian` and
         * `@mnaoumov/obsidian-lib` to vault scripts at runtime. The rule is registered under both plugin names.
         */
        'import-x/no-extraneous-dependencies': 'off',
        'import/no-extraneous-dependencies': 'off',
        /*
         * The rule asks for `showAutoHideNotice()`, which came with `@mnaoumov/obsidian-lib` 15.3.0. These files load
         * the copy `CodeScript Toolkit` serves, and its latest release, 16.0.0, serves 15.1.0, where that import fails
         * and every demo button with it. It can come back once a released `CodeScript Toolkit` serves 15.3.0 or later.
         */
        'obsidian-dev-toolkit/no-raw-notice': 'off',
        /*
         * The rule asks for, and its fix inserts, `import dedent from 'dedent'`. These files run through
         * `CodeScript Toolkit` from a vault copied out of the repository (the release zip, the buttons suite's temp
         * vault), where no `node_modules` holds `dedent`, so that import fails to load the whole setup module and every
         * demo button with it. The other import-inserting fixes here are safe: `prefer-noop-async` and
         * `prefer-component-ex` import from `@mnaoumov/typescript-lib` and `@mnaoumov/obsidian-lib`, which
         * `CodeScript Toolkit` serves itself.
         */
        'typescript-dev-toolkit/prefer-dedent': 'off',
        // `CodeScriptToolkit` is the vault's script folder, named in the plugin's settings and in every demo note.
        'unicorn/filename-case': 'off'
      }
    }
  ]);
}

/*
 * A plugin's own config commonly ignores `demo-vault/**`, since the vault is committed and so in no ignore file. That
 * hid the setup files from every check, so a global un-ignore of the path to them comes AFTER the consumer's configs:
 * a later negated pattern wins, and an earlier one is overridden. The folders on the way are re-included first,
 * because a file inside an ignored folder cannot be un-ignored. Nothing else in the vault is re-included.
 */
function getDemoVaultSetupUnignoreConfigs(): Linter.Config[] {
  return defineConfig(
    globalIgnores(
      [
        `!${ObsidianPluginRepoPaths.DemoVault}/`,
        `!${DEMO_VAULT_ASSETS_FOLDER}/`,
        `!${DEMO_VAULT_SCRIPTS_FOLDER}/`,
        ...DEMO_VAULT_SETUP_FILES.map((file) => `!${file}`)
      ],
      'obsidian-dev-toolkit/demo-vault-setup-files'
    )
  );
}
/*
 * A GitHub workflow is YAML, which no language of the shared config parses, so it goes through
 * `obsidianmd/plain-text` as `LICENSE` does, and the rule parses the text itself. This is the one place a workflow
 * check runs in CI: `npm run lint` is part of the gate, while `check-plugin` is not. ESLint walks `.github/` by
 * default; only `node_modules` and `.git` are ignored unless a project says otherwise.
 */
function getGitHubWorkflowConfigs(): Linter.Config[] {
  return defineConfig([
    {
      files: [GITHUB_WORKFLOW_FILES],
      language: 'obsidianmd/plain-text',
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin,
        obsidianmd
      },
      rules: {
        'obsidian-dev-toolkit/docs-build-in-ci': 'error',
        'obsidian-dev-toolkit/no-dispatch-input-on-other-triggers': 'error',
        'obsidian-dev-toolkit/pages-deploy-own-job': 'error',
        'obsidian-dev-toolkit/release-runs-integration-tests': 'error'
      }
    }
  ]);
}

function getIntegrationTestConfigs(context: EslintConfigContext): Linter.Config[] {
  return defineConfig([
    {
      /*
       * An integration test that drives the UI with `dispatchEvent(new KeyboardEvent(...))` produces an
       * UNTRUSTED event, and Obsidian and CodeMirror gate on `isTrusted` — so the test can exercise
       * nothing while still passing. Only integration tests are covered: a unit test has no real input
       * pipeline to reach, so dispatching is the only thing it can do.
       *
       * Android files used to be exempt BY FILENAME, on the grounds that the trusted helpers were built on
       * `window.electron` and so could not be reached from a phone at all. That exemption is gone: the
       * harness gained a mobile trusted-input path, and `clickElement`, `clickMouse`, `pressKey` and
       * `typeIntoEditor` all work there. Only the hover helpers still throw, because `:hover` has no touch
       * equivalent — a file reaching for those has to branch on `Platform.isDesktopApp`, which is the same
       * thing a `*.cross-platform.*` file has always had to do.
       */
      files: context.sourceFolders.map((sourceFolder) => join(sourceFolder, ObsidianPluginRepoPaths.AnyPath, ObsidianPluginRepoPaths.AnyIntegrationTestTs)),
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        /*
         * A bare `app.vault.setConfig` in a test can be undone by the `vault.reloadConfig` its own save queues, which on
         * a slow device reads a value saved earlier; `lib.useVaultConfig` / `lib.withVaultConfig` from
         * `obsidian-integration-testing` 18.4.0 hold the reload off. Screenshot capture suites are covered too: a
         * capture taken after the reload reverted its theme or layout setting is a wrong picture, not a cosmetic one.
         */
        'obsidian-dev-toolkit/no-bare-vault-set-config': 'error',
        'obsidian-dev-toolkit/no-untrusted-input-events': 'error',
        /*
         * An integration test reaches Obsidian through `evalInObsidian` / `pollInObsidian` closures, which run in the
         * renderer, where `window` and `document` always exist. The file itself is linted with the Node test globals,
         * which declare neither, so every `window.requireAsync?.(...)` or `(window as X).__obsidianLib?.y` in such a
         * closure was reported as optional chaining on an undeclared variable. Declaring the browser globals for the
         * file instead would hide a real `window` read in its Node half, so the rule gives way here.
         */
        'unicorn/no-optional-chaining-on-undeclared-variable': 'off'
      }
    }
  ]);
}

/*
 * The Community directory requires a root `LICENSE`, and `obsidianmd/validate-license` checks that it is not
 * the sample plugin's notice left unedited: the sample's copyright holder, and the year of such a line. Any other
 * holder's line is not checked at all, so the year of the author's own notice never turns a repo red.
 * `obsidianmd.configs.recommended` already lints `LICENSE` through the plugin's `obsidianmd/plain-text`
 * language, at `warn`; this block only raises it to an error.
 */
function getLicenseConfigs(): Linter.Config[] {
  return defineConfig([
    {
      files: [ObsidianPluginRepoPaths.License],
      language: 'obsidianmd/plain-text',
      plugins: {
        obsidianmd
      },
      rules: {
        'obsidianmd/validate-license': 'error'
      }
    }
  ]);
}

/*
 * The root `manifest.json` is what the Community directory's automated review actually reads.
 * `obsidianmd/validate-manifest` checks it the way that review does (the keys, their types, and the words and
 * format of the id, name and description); `obsidianmd.configs.recommended` turns it on at `warn`, and this
 * block raises it to an error.
 *
 * Its `checkId` option stays at upstream's default, off. A published plugin's id can never change (a new id orphans
 * every install, its settings and its hotkeys), and most listed plugins' ids hold `obsidian`, so `checkId: true` failed
 * every such repository's lint with a finding it can never fix. Lint cannot tell a listed plugin from a new one without
 * the network, so the id's words are checked where it can: `check-plugin` and the release guard
 * (`plugin-release-checks.ts`) report them unless the id is listed in the community directory. A new plugin that
 * wants the lint-time check too passes `['error', { checkId: true }]` in its own config.
 *
 * The in-house `manifest-*` rules hold only what upstream does not check, and report nothing it already does.
 * `manifest.json` is strict JSON, so an `eslint-disable` comment in it is a parse error AND would stop Obsidian
 * loading the plugin. That makes the config the only place a check can be waived, which is why each in-house
 * check is a rule of its own, and why a word an existing plugin already uses is waived through `validate-manifest`'s own options:
 * `allowedWords` for one word in one field.
 */
function getManifestConfigs(): Linter.Config[] {
  return defineConfig([
    {
      files: [ObsidianPluginRepoPaths.ManifestJson],
      language: 'json/json',
      plugins: {
        'json': jsonPlugin,
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin,
        obsidianmd
      },
      rules: {
        'obsidian-dev-toolkit/manifest-description': 'error',
        'obsidian-dev-toolkit/manifest-funding-url': 'error',
        'obsidian-dev-toolkit/manifest-id': 'error',
        'obsidian-dev-toolkit/manifest-name': 'error',
        'obsidianmd/validate-manifest': 'error'
      }
    },
    {
      // A plugin's `package.json` carries no `description`: `manifest.json` holds its one description. The rule
      // checks that the file sits beside a `manifest.json` and a `src/main.ts`, so a published package is left alone.
      files: [ObsidianPluginRepoPaths.PackageJson],
      language: 'json/json',
      plugins: {
        'json': jsonPlugin,
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/plugin-package-json-description': 'error'
      }
    }
  ]);
}

/*
 * Every file set that is exempt from the Node-builtins bans, in one place.
 *
 * Two rules ban Node builtins, and they are NOT interchangeable. `import-x/no-nodejs-modules` is ours, it is
 * an error, and its waivers are tolerated by the community-directory review runner. `obsidianmd/no-nodejs-modules`
 * arrives via `obsidianmd.configs.recommended` (see `getObsidianLintConfigs`) and is strictly weaker on static
 * imports — its own source says "Static import declarations can never be guarded at runtime", so it reports every
 * `ImportDeclaration` of a builtin unconditionally and only `import()` / `require()` get guard-awareness. It is
 * also one the consumer CANNOT WAIVE: the directory runner sets
 * `eslint-comments/no-restricted-disable: ['error', 'obsidianmd/*', ...]`, exempting only
 * `obsidianmd/ui/sentence-case`, so an inline disable of it trades a warning for an error in a review. That is why
 * every exemption below has to live here in the shared config rather than as a comment at the call site.
 *
 * One further exemption deliberately lives elsewhere: `getImportXConfigs` turns off only `import-x/no-nodejs-modules`
 * for `context.scriptFiles`. It needs no `obsidianmd` twin, because `getObsidianLintConfigs` scopes the obsidianmd
 * rules to `context.sourceFiles`, so they never reach scripts in the first place.
 */
function getNodeBuiltinsConfigs(context: EslintConfigContext): Linter.Config[] {
  return defineConfig([
    {
      // Integration tests run in a Node environment and legitimately read files / paths, so the Node-builtins bans do not apply to them.
      files: context.sourceFolders.map((sourceFolder) => join(sourceFolder, ObsidianPluginRepoPaths.AnyPath, ObsidianPluginRepoPaths.AnyIntegrationTestTs)),
      rules: {
        'import-x/no-nodejs-modules': 'off',
        'obsidianmd/no-nodejs-modules': 'off'
      }
    },
    {
      /*
       * A `desktop-` prefixed module is desktop-only by convention: it is reached only through a
       * `Platform.isDesktopApp`-gated dynamic `import()` in its caller, so its static Node imports never
       * load on mobile. Neither rule can see that gate, because it sits one file up — the correctly-written pattern
       * reports anyway, and no author-side rewrite silences it.
       *
       * Exempting BY FILENAME rather than by a disable comment carries a trade-off knowingly: the exemption keys
       * off what the file is NAMED rather than what it does, so the prefix is load-bearing. A desktop-only module
       * that skips the prefix keeps reporting, and a cross-platform module that wrongly takes it gets an exemption
       * it should not have.
       */
      files: context.sourceFolders.map((sourceFolder) => join(sourceFolder, ObsidianPluginRepoPaths.AnyPath, ObsidianPluginRepoPaths.AnyDesktopTs)),
      rules: {
        'import-x/no-nodejs-modules': 'off',
        'obsidianmd/no-nodejs-modules': 'off'
      }
    },
    {
      /*
       * A unit test runs under vitest in Node and is never bundled into `main.js`, so the Node-builtins bans do not
       * apply to it either — the identical argument the integration-test block above already accepts. This also
       * covers the SUT-grouped `*.desktop.test.ts` shape, which names the platform as a dot segment after the
       * subject under test rather than as a `desktop-` prefix.
       */
      files: context.testFiles,
      rules: {
        'import-x/no-nodejs-modules': 'off',
        'obsidianmd/no-nodejs-modules': 'off'
      }
    }
  ]);
}

function getObsidianLintConfigs(context: EslintConfigContext): Linter.Config[] {
  const obsidianRecommendedConfigs = obsidianmd.configs.recommended;

  /*
   * A builtin this config sets itself must not ALSO run through `obsidianmd/rule-custom-message`, or a consumer's own
   * `'no-console': 'off'` is inert and every console line is reported twice. See `obsidianmd-rule-custom-message.ts`.
   */
  const ownedRuleNames = new Set(getEslintCoreConfigs(context).flatMap((config) => Object.keys(config.rules ?? {})));

  /*
   * A block that names a `language` lints a file that is not code (`package.json`, `manifest.json`, `LICENSE`, an
   * English locale `.json`) and is already scoped to it, so it keeps its own `files`. Narrowed to the source files instead,
   * it would parse every `.ts` file as JSON or plain text.
   */
  const scopedObsidianRecommendedConfigs = obsidianRecommendedConfigs.map((config) => {
    return config.language === undefined
      ? {
        ...moveRestrictedImportsToCoreRule(stripOwnedRuleCustomMessageEntries({ config, ownedRuleNames })),
        files: context.sourceFiles
      }
      : config;
  });

  return defineConfig([
    {
      extends: [scopedObsidianRecommendedConfigs],
      plugins: {
        obsidianmd
      }
    }
  ]);
}

function getObsidianOverrideConfigs(context: EslintConfigContext): Linter.Config[] {
  return defineConfig([
    {
      files: context.sourceFolders.map((sourceFolder) => join(sourceFolder, ObsidianPluginRepoPaths.MainTs)),
      rules: {
        'import-x/no-default-export': 'off'
      }
    },
    {
      files: context.allFiles(),
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        /*
         * Deliberately here, on `allFiles()`, rather than beside `no-untrusted-input-events` in
         * `getIntegrationTestConfigs()` (owner, 2026-09-09). An `evalInObsidian` call is unmistakable, so a
         * file that makes none is untouched and a broad glob costs nothing -- while script code that drives
         * a real Obsidian outside a test (`demo-vault-buttons.ts`) is under the same transport cap and would
         * otherwise be enforced nowhere.
         */
        'obsidian-dev-toolkit/no-over-cap-wait-in-eval-in-obsidian': 'error',
        /*
         * Obsidian 1.13.0 renamed the close button of a dialog, so the old class alone closes nothing, silently. On
         * every file, since test setup scripts and code that drives Obsidian outside a test close dialogs too.
         */
        'obsidian-dev-toolkit/no-stale-modal-close-selector': 'error',
        'obsidian-dev-toolkit/require-component-suffix': 'error',
        /*
         * `component.register(() => x[Symbol.dispose]())` has a dedicated helper in `@mnaoumov/obsidian-lib`
         * (11.0.0+), which every plugin built with this toolkit depends on, so the report names it.
         */
        'typescript-dev-toolkit/no-direct-dispose-call': ['error', { registerHelperName: 'registerDisposable' }],
        /*
         * An `evalInObsidian` / `pollInObsidian` callback is serialized and run inside Obsidian, where the
         * module's imports are not in scope, so a `dedent` template there throws `dedent is not defined`.
         */
        'typescript-dev-toolkit/prefer-dedent': ['error', { ignoreInsideCallsTo: ['evalInObsidian', 'pollInObsidian'] }],
        /*
         * The same holds for `noopAsync()`: the fix rewrites `Promise.resolve()` and adds a top-level import that
         * the serialized callback cannot see. The option needs `@mnaoumov/typescript-dev-toolkit` 15.4.0+, whose
         * older schema is empty, which is why the peer range starts there.
         */
        'typescript-dev-toolkit/prefer-noop-async': ['error', { ignoreInsideCallsTo: ['evalInObsidian', 'pollInObsidian'] }],
        /*
         * Obsidian's `Component` has its own `removeChild(component)` for the component lifecycle, unrelated
         * to `Node#removeChild`. The rule matches on the method name alone, so every report here is a
         * component being unloaded, and following the advice calls a `remove()` that does not exist -- which
         * is what `tsc` said when the fixer was let loose on them.
         */
        'unicorn/prefer-dom-node-remove': 'off',
        /*
         * Directly contradicts `obsidianmd/no-global-this`: this rule rewrites `window.x` to `globalThis.x`, and
         * that one forbids `globalThis` outright. With both enabled, `--fix` applies one and then the other
         * reverts it, which ESLint reports as `ESLintCircularFixesWarning` across 29 files. Obsidian's own
         * guidance wins in an Obsidian library, so this is the rule that gives way.
         */
        'unicorn/prefer-global-this': 'off'
      }
    },
    {
      /*
       * Obsidian's internal API is typed in `obsidian-typings`, so a `declare module 'obsidian'` augmentation in
       * shipped source may carry only the plugin's own custom-event overloads, no local interface, intersection or cast
       * writes members onto an Obsidian type, and an Obsidian class is never cast to a constructor type written on the
       * spot. Tests are exempt: a mock shape or a harness global never ships.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-local-obsidian-internals': 'error'
      }
    },
    {
      /*
       * Every method entry of a plugin API contract carries an `input` and an `output` schema, so a `{}` entry that
       * validates nothing cannot come back where the contract type is untyped and the compiler does not refuse it.
       * Tests are exempt: they may publish a deliberately broken contract.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/require-plugin-api-contract-schemas': 'error'
      }
    },
    {
      /*
       * A plugin's display name is marked as code: backticks in a comment (`plugin-name-as-code`, autofixed), a
       * `appendCodeBlock()` in UI (`plugin-name-as-code-in-ui`, reported only). Both take
       * `{ additionalPluginNames: [...] }` for names the shared list lacks, and `{ excludedPluginNames: [...] }` for a
       * name that is an ordinary word in that project, its own manifest `name` included.
       */
      files: context.allFiles(),
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/plugin-name-as-code': 'error',
        'obsidian-dev-toolkit/plugin-name-as-code-in-ui': 'error'
      }
    },
    {
      /*
       * A `<code>` element in UI is built with `appendCodeBlock()`: a bare `createEl('code', ...)` gets no inline-code
       * chip in Obsidian's UI, only a monospace font. Tests are exempt: a fixture may build any element.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-bare-code-element': 'error'
      }
    },
    {
      /*
       * A notice's buttons go through the `buttons` option of `PluginNoticeComponent.showNotice()`, or a row built with
       * `createNoticeButtons()`: bare ones touch each other, and a long label is cut off. Tests are exempt: a fixture
       * may build any button.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-hand-made-notice-button': 'error'
      }
    },
    {
      /*
       * A notice is shown with `PluginNoticeComponent.showNotice()`, or `showAutoHideNotice()` where no plugin is at
       * hand: one built with `new Notice()` can vanish unread. Tests are exempt: a fixture may show any notice.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-raw-notice': 'error'
      }
    },
    {
      /*
       * A value to copy is shown with `CopyableValueComponent`, never in a read-only text box beside a copy button,
       * which cuts a long value off. Tests are exempt: a fixture may build any control.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-read-only-copyable-text-input': 'error'
      }
    },
    {
      /*
       * The community directory scorecard reports a `createElement()` call on any object, while
       * `obsidianmd/prefer-create-el` skips one on a document whose window `obsidian.d.ts` types without Obsidian's
       * helpers (`el.ownerDocument.createElement('span')`). The rule leaves the global `document.createElement(tag)`
       * to that rule, so the two never report one call. Tests are exempt: a fixture may build any element.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-create-element': 'error'
      }
    },
    {
      /*
       * A command name in UI is one code element for the whole `Plugin: Command` string, built with
       * `appendCodeBlock()`: never bold, plain, quoted, or with only the plugin name in code. It takes the same plugin
       * name options as `plugin-name-as-code-in-ui`. Tests are exempt: a fixture may build any text.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/command-name-as-code-in-ui': 'error'
      }
    },
    {
      /*
       * UI text says "properties", as Obsidian does; "frontmatter" stays for the raw YAML block, code and the API. Read
       * in notices, setting names and descriptions, element text, command names and translation files. A project
       * whose UI is about the raw YAML passes `{ allowedPhrases: [...] }`. Tests are exempt: a fixture may say anything.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-user-facing-frontmatter': 'error'
      }
    },
    {
      /*
       * A translated sentence is one string with named placeholders, never `part1` + an inline value + `part2`: a
       * translator cannot reorder fragments. Only the translation files under an `i18n/locales/` folder are checked,
       * since `part1` is an ordinary key anywhere else. Tests are exempt.
       */
      files: [SPLIT_SENTENCE_LOCALE_FILES],
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-split-sentence-locale-keys': 'error'
      }
    },
    {
      /*
       * A dynamic `import()` of a Node builtin stays a native `import()` in a CommonJS plugin bundle, which Obsidian's
       * renderer cannot load, so it fails only when it runs. `desktop-` modules are NOT exempt: the trap is the same
       * there, and the fix is a static import in one. Tests are exempt: they run in Node.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-dynamic-node-builtin-import': 'error'
      }
    },
    {
      /*
       * A plugin patches through `MonkeyAroundComponent` or `patchMethod` from `@mnaoumov/obsidian-lib`, never through
       * `monkey-around` directly, whose `around` leaves the uninstaller to the caller. A rule of its own rather than a
       * `no-restricted-imports` entry, which a consumer's own entries would replace. Tests are exempt.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-monkey-around-import': 'error'
      }
    },
    {
      /*
       * A shipped component extends `ComponentEx` from `@mnaoumov/obsidian-lib`, never Obsidian's raw `Component`:
       * every plugin built with this toolkit depends on `obsidian-lib` already, and `ComponentEx` adds child tracking,
       * an awaitable async load and `Disposable`. Tests are exempt: a test double may extend whatever it needs.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/prefer-component-ex': 'error'
      }
    },
    {
      /*
       * A plugin whose `manifest.json` `description` starts with `Deprecated: ` keeps only the notice pointing at its
       * successor, so a command, view, event or other feature it still registers is reported. The rule finds the
       * plugin root itself and does nothing in a plugin that is not deprecated. Tests are exempt.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/deprecated-plugin-notice-only': 'error'
      }
    },
    {
      /*
       * A plugin names its GitHub repository in `getGitHubRepo()`, and `PluginBase` from `@mnaoumov/obsidian-lib`
       * registers `Report a bug`, `Request a feature` and `Start a discussion`; none of the three handlers is created by
       * hand. The rule does nothing outside a plugin or in a deprecated one. Tests are exempt.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/community-commands-from-plugin-base': 'error'
      }
    },
    {
      /*
       * A member read off the bare global `window` reads the MAIN window, never the popout the code may run for, so it
       * is pointed to `activeWindow`. A binding named `window` in the file, the timers, `open` and the listener methods
       * are left alone. Tests are exempt: they run outside a popout.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/prefer-active-window': 'error'
      }
    },
    {
      /*
       * Code that acts on every window goes through `forEachWindow` from `@mnaoumov/obsidian-lib`, never a hand-rolled
       * `workspace.on('window-open')` subscription, which misses the main window and the pop-outs already open and
       * needs its own `window-close` bookkeeping. Tests are exempt: they trigger the event on a fake workspace.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/prefer-for-each-window': 'error'
      }
    },
    {
      /*
       * A plugin reads its per-note settings from one top-level property, its name in camelCase, never from a flat key
       * of its own. The rule takes the name from the plugin's `manifest.json` and does nothing outside a plugin; a key
       * that holds the note's data goes in its `allowedKeys` option. Tests are exempt: they build notes of any shape.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/note-settings-under-plugin-key': 'error'
      }
    },
    {
      /*
       * A code block language is global to the vault and Obsidian allows one processor for each, so the language a
       * plugin registers starts with its name in kebab-case. The rule takes the name from the plugin's `manifest.json`
       * and does nothing outside a plugin; an old name kept as an alias goes in its `allowedLanguages` option. Tests
       * are exempt: they register languages of any shape.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/code-block-language-prefix': 'error'
      }
    },
    {
      /*
       * A path-list setting (`*Paths`, `*Folders`, `*Globs`, `*PathPatterns`) is matched through `PathSettings` from
       * `@mnaoumov/obsidian-lib/path-settings`, never by a hand-rolled substring, prefix, folder-helper or `RegExp` test
       * of each entry, so every plugin takes plain paths, globs and regular expressions in one syntax. Tests are
       * exempt: they build expected values from such lists.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/prefer-path-settings': 'error'
      }
    },
    {
      /*
       * A plugin takes over built-in commands through `CoreCommandReplacementComponent` from `@mnaoumov/obsidian-lib`,
       * never by patching `app.commands.findCommand` / `listCommands` or writing `app.commands.commands` itself, and the
       * setting the component reads defaults to `false`, so the user's hotkeys stay on the built-in commands until the
       * user accepts the offer. Tests are exempt: they patch a fake command manager.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/core-command-replacement-default-off': 'error',
        'obsidian-dev-toolkit/prefer-core-command-replacement-component': 'error'
      }
    },
    {
      /*
       * The view of a type is read through the `@mnaoumov/obsidian-lib/view-of-type` helpers, never as
       * `getLeavesOfType(type)[0]?.view`, which can be a deferred placeholder, or a hand-rolled `!leaf.isDeferred`
       * lookup, which misses an unknown-view stand-in. Tests are exempt: they build their own leaves.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/prefer-view-of-type': 'error'
      }
    },
    {
      /*
       * A whole-vault walk a plugin starts while it loads (from `onload`, `onloadAsync` or an `onLayoutReady`
       * callback) runs before the metadata cache has finished indexing, so it reads an incomplete cache and slows
       * startup; it starts from `MetadataCacheReadyComponent` or after `await ensureMetadataCacheReady(app)` instead.
       * Tests are exempt: they set up their own vault.
       */
      files: context.sourceFiles,
      ignores: context.testFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/no-vault-walk-before-metadata-cache-ready': 'error'
      }
    },
    {
      /*
       * Every Obsidian workaround marker has a canary integration test that proves the workaround is still needed, and
       * every canary names a marked workaround. Tests are NOT exempt: the canaries live in them.
       */
      files: context.sourceFiles,
      plugins: {
        'obsidian-dev-toolkit': obsidianDevToolkitPlugin
      },
      rules: {
        'obsidian-dev-toolkit/workaround-canary': 'error'
      }
    }
  ]);
}

/* v8 ignore stop */
