/**
 * @file
 *
 * Shared vitest configuration for Obsidian plugins.
 *
 * Every plugin in the workspace declares the same six vitest projects — `unit-tests` plus the
 * `integration-tests:{no-app,desktop,desktop:after-layout-ready,desktop-performance,android}` family — with the same timeouts,
 * `setupFiles`, and `globalSetup` wiring. Maintaining that per repo means a convention change costs one
 * near-identical edit per plugin, and any repo that is missed drifts silently. This module owns that
 * configuration once, so a plugin's `scripts/vitest-config.ts` collapses to a single call.
 *
 * The seam mirrors the ESLint one (`defineEslintConfigs`): the factory builds a context holding the standard projects, the caller edits
 * it in place through {@link DefineObsidianPluginVitestConfigOptions.editContext}, and appends any
 * project the base does not know about through
 * {@link DefineObsidianPluginVitestConfigOptions.customProjects}.
 */

import type { VitestReporter } from '@mnaoumov/typescript-dev-toolkit/test-runners/vitest-config';
import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';
import type {
  TestProjectConfiguration,
  TestProjectInlineConfiguration,
  ViteUserConfig
} from 'vitest/config';
import type {
  BaseSequencer,
  TestProject,
  TestSequencerConstructor,
  TestSpecification
} from 'vitest/node';

import {
  DEFAULT_VITEST_REPORTERS,
  DEFAULT_VITEST_TEST_EXCLUDE
} from '@mnaoumov/typescript-dev-toolkit/test-runners/vitest-config';
import { assertVitestPeerVersions } from '@mnaoumov/typescript-dev-toolkit/test-runners/vitest-peers';
import { statSync } from 'node:fs';
import process from 'node:process';

import {
  DEFAULT_EVAL_CAP_IN_MILLISECONDS,
  DESKTOP_PERFORMANCE_TEST_FILE_SUFFIX,
  PERFORMANCE_EVAL_CAP_IN_MILLISECONDS
} from './performance-eval-cap.ts';
import { PLUGIN_DATA_ENVIRONMENT_OPTION_NAME } from './plugin-data.ts';

/**
 * The `test` section of a single vitest project entry.
 */
export type ObsidianPluginVitestProjectConfig = NonNullable<TestProjectInlineConfiguration['test']>;

/**
 * One entry of a vitest `reporters` list: the name of a built-in reporter or a reporter instance. The same shape as
 * the library configuration's {@link VitestReporter}.
 */
export type ObsidianPluginVitestReporter = VitestReporter;

// The library configuration's pinned reporters, re-exported so a plugin repo that assembles its vitest projects by
// hand needs only this package.
// eslint-disable-next-line unicorn/prefer-export-from -- The binding is also used below, so it is imported once.
export { DEFAULT_VITEST_REPORTERS };

/*
 * How much a project's per-test budget clears `DEFAULT_EVAL_CAP_IN_MILLISECONDS` by — the per-eval cap
 * BOTH transports enforce, restated in `performance-eval-cap.ts` (the harness is an optional peer) and pinned
 * there to the harness's own constant by a unit test, so the budgets below and the cap they are sized against
 * can never be two numbers. One `evalInObsidian` closure
 * gets that much and no more, measured from the moment the transport dispatches it; outrunning it raises
 * `EvalCapExceededError`, which names the cap, the transport that enforced it, and the `pollInObsidian`
 * remedy — the one message that turns "this timed out" into "this closure asked for more time than
 * exists".
 *
 * A test budget EQUAL to the cap makes the cap's own diagnosis unreachable: vitest starts its clock at
 * the top of the test and the transport starts its own only once the eval is dispatched, so vitest always
 * wins by the few milliseconds in between and reports its anonymous `Test timed out in 30000ms`. That is
 * not a hypothetical — it is how every over-cap desktop eval had surfaced here until this margin existed,
 * and one of them aborted an otherwise green release five minutes into the preflight with no indication
 * of which wait was to blame (measured 2026-09-15: 30044 ms burned against a 30000 ms budget).
 *
 * The margin has to cover everything a test does BEFORE the eval that hangs — earlier ones included —
 * so it is a healthy fraction of the cap rather than a couple of seconds.
 */
const TRANSPORT_EVAL_CAP_MARGIN_IN_MILLISECONDS = 15_000;

/*
 * Android was never affected, and that asymmetry is the evidence the desktop equality was an oversight
 * rather than a decision: its budget has always been double the Appium cap, so an over-cap mobile closure
 * has always been able to report itself.
 */
const ANDROID_TIMEOUT_IN_MILLISECONDS = 60_000;
const HOOK_TIMEOUT_MULTIPLIER = 4;

/*
 * The performance project's budget clears its own per-eval cap by the same margin, for the same reason
 * the regular budget clears the transport default: an equal budget lets vitest's anonymous timeout win
 * the race against the cap's own `EvalCapExceededError`.
 */
const PERFORMANCE_TIMEOUT_IN_MILLISECONDS = PERFORMANCE_EVAL_CAP_IN_MILLISECONDS + TRANSPORT_EVAL_CAP_MARGIN_IN_MILLISECONDS;

/**
 * The per-test budget of the regular integration projects, in milliseconds.
 *
 * Exported because a repo that assembles its vitest projects by hand instead of through
 * {@link defineObsidianPluginVitestConfig} still needs the same relationship to the per-eval cap, and
 * restating the number there is how the two drift apart.
 */
export const INTEGRATION_TEST_TIMEOUT_IN_MILLISECONDS = DEFAULT_EVAL_CAP_IN_MILLISECONDS + TRANSPORT_EVAL_CAP_MARGIN_IN_MILLISECONDS;

const ANDROID_TEST_FILES = 'src/**/*.android.integration.test.ts';
const CROSS_PLATFORM_TEST_FILES = 'src/**/*.cross-platform.integration.test.ts';
const DECLARATION_FILES = 'src/**/*.d.ts';
const DESKTOP_PERFORMANCE_TEST_FILES = `src/**/*${DESKTOP_PERFORMANCE_TEST_FILE_SUFFIX}`;
const DESKTOP_TEST_FILES = 'src/**/*.desktop.integration.test.ts';
const INTEGRATION_TEST_FILES = 'src/**/*.integration.test.ts';
const NO_APP_TEST_FILES = 'src/**/*.no-app.integration.test.ts';
const UNIT_TEST_FILES = 'src/**/*.test.ts';
const UNIT_TEST_GLOBAL_STUBS_PROJECT_NAME = 'unit-tests:global-stubs';

/*
 * Runs before the harness's own setup in every project that loads the plugin from `dist/build/main.js`,
 * and refuses to start when that build is missing or older than the source. A plugin's
 * `test:integration*` scripts call vitest directly and never build, so without it a session that edits
 * `src/` and runs one integration project tests the previous build and reads the result as a defect.
 */
const STALE_BUILD_GLOBAL_SETUP = '@mnaoumov/obsidian-dev-toolkit/test-runners/stale-build-global-setup';

const DEFAULT_GLOBAL_SETUP = 'obsidian-integration-testing/vitest-global-setup-plugin';

/*
 * The per-worker setup of every project that drives an Obsidian window: the harness's own, then the removal of the
 * notices an earlier test file left over the elements the next one clicks.
 */
const OBSIDIAN_SETUP_FILES: readonly string[] = [
  'obsidian-integration-testing/vitest-setup',
  '@mnaoumov/obsidian-dev-toolkit/test-runners/clear-leftover-notices-vitest-setup'
];

const DEFAULT_SEQUENCER_NAME = 'BaseSequencer';

const PLUGIN_DATA_GLOBAL_SETUP = '@mnaoumov/obsidian-dev-toolkit/test-runners/plugin-data-vitest-global-setup';

/*
 * The global setups whose `pluginEnableTiming: 'after-layout-ready'` twin this package ships, keyed by the
 * startup-timed module a desktop project names. The timing is an option of `createSetup`, so a setup module cannot be
 * re-timed from outside it: only a module listed here can be swapped for its twin.
 */
const AFTER_LAYOUT_READY_GLOBAL_SETUPS: ReadonlyMap<string, string> = new Map([
  [
    '@mnaoumov/obsidian-dev-toolkit/integration-test-vitest-global-setup',
    '@mnaoumov/obsidian-dev-toolkit/integration-test-after-layout-ready-vitest-global-setup'
  ],
  [DEFAULT_GLOBAL_SETUP, '@mnaoumov/obsidian-dev-toolkit/test-runners/after-layout-ready-vitest-global-setup']
]);

const DESKTOP_AFTER_LAYOUT_READY_PROJECT_NAME = 'integration-tests:desktop:after-layout-ready';
const OBSIDIAN_VERSION_ENV_VARIABLE_NAME = 'OBSIDIAN_VERSION';
const PUBLIC_LATEST_OBSIDIAN_VERSION = 'public-latest';
const SHARED_EXCLUDE = DEFAULT_VITEST_TEST_EXCLUDE;

/**
 * The options for defining a plugin's vitest configuration.
 */
export interface DefineObsidianPluginVitestConfigOptions {
  /**
   * A function that builds projects the base configuration does not know about, such as a plugin's own
   * `integration-tests:demo-vault` project. The returned projects are appended after the standard ones.
   *
   * @param context - The vitest configuration context.
   * @returns The extra projects.
   */
  readonly customProjects?: (context: ObsidianPluginVitestConfigContext) => TestProjectConfiguration[];

  /**
   * A function that edits the vitest configuration context before it is assembled into a configuration.
   *
   * @param context - The vitest configuration context.
   */
  readonly editContext?: (context: ObsidianPluginVitestConfigContext) => void;
}

/**
 * The context for defining a plugin's vitest configuration.
 *
 * Every member is live: the arrays and objects it exposes are the very ones the assembled configuration
 * is built from, so editing them in place through
 * {@link DefineObsidianPluginVitestConfigOptions.editContext} is what customizes the result.
 */
export class ObsidianPluginVitestConfigContext {
  /**
   * The `integration-tests:android` project, running the mobile-only and cross-platform suites against an
   * Android emulator through Appium.
   */
  public readonly android: ObsidianPluginVitestProjectConfig = {
    environment: 'node',
    environmentOptions: {
      obsidianTransport: {
        appiumUrl: 'http://localhost:4723',
        avdName: 'obsidian_test',
        type: 'obsidian-android-appium'
      }
    },
    fileParallelism: false,
    globalSetup: [STALE_BUILD_GLOBAL_SETUP, 'obsidian-integration-testing/vitest-global-setup-plugin'],
    hookTimeout: ANDROID_TIMEOUT_IN_MILLISECONDS * HOOK_TIMEOUT_MULTIPLIER,
    include: [ANDROID_TEST_FILES, CROSS_PLATFORM_TEST_FILES],
    name: 'integration-tests:android',
    setupFiles: [...OBSIDIAN_SETUP_FILES],
    testTimeout: ANDROID_TIMEOUT_IN_MILLISECONDS
  };

  /**
   * The per-test budget of the Android integration project, in milliseconds. Booting an emulator and
   * driving it over Appium is slower than the desktop path, hence its own constant.
   *
   * @default `60000`
   */
  public readonly androidTimeoutInMilliseconds = ANDROID_TIMEOUT_IN_MILLISECONDS;

  /**
   * The per-test budget of the regular integration projects, in milliseconds.
   *
   * It deliberately CLEARS the transports' per-eval cap rather than matching it, so that a closure which
   * outruns the cap fails with the harness's `EvalCapExceededError` — naming the cap and the remedy —
   * instead of with vitest's anonymous timeout. Lowering it to the cap restores that blind spot.
   *
   * @default `45000`
   */
  public readonly bigTimeoutInMilliseconds = INTEGRATION_TEST_TIMEOUT_IN_MILLISECONDS;

  /**
   * The coverage `exclude` globs. Push onto it to drop more files from the coverage report.
   *
   * Declaration files are excluded by default because the coverage `include` below is `src/**\/*.ts`,
   * which a `.d.ts` matches. A declaration file emits no runtime code, so it reports 0% and no test can
   * ever raise it — a plugin that grows one under `src/` silently loses its 100% gate, and the usual
   * remedy of an inline `v8 ignore` comment does not apply to a type-only file.
   */
  public readonly coverageExclude: string[] = [UNIT_TEST_FILES, DECLARATION_FILES];

  /**
   * The `integration-tests:desktop` project, running the desktop-only and cross-platform suites against a
   * real desktop Obsidian over CDP.
   */
  public readonly desktop: ObsidianPluginVitestProjectConfig = {
    environment: 'node',
    fileParallelism: false,
    globalSetup: [STALE_BUILD_GLOBAL_SETUP, DEFAULT_GLOBAL_SETUP],
    hookTimeout: INTEGRATION_TEST_TIMEOUT_IN_MILLISECONDS * HOOK_TIMEOUT_MULTIPLIER,
    include: [DESKTOP_TEST_FILES, CROSS_PLATFORM_TEST_FILES],
    name: 'integration-tests:desktop',
    setupFiles: [...OBSIDIAN_SETUP_FILES],
    testTimeout: INTEGRATION_TEST_TIMEOUT_IN_MILLISECONDS
  };

  /**
   * The `globalSetup` of the `integration-tests:desktop:after-layout-ready` project, or `false` to leave that
   * project out.
   *
   * That project runs every desktop suite a second time with the plugin under test enabled once the vault's layout
   * is ready, the way a user turns it on in settings, rather than during startup. It is a copy of
   * {@link ObsidianPluginVitestConfigContext.desktop}, taken after `editContext`, so every edit made there carries
   * over; only its name and its `globalSetup` differ. Its name sits under `integration-tests:desktop:*`, so a script
   * that runs `integration-tests:desktop` runs it too.
   *
   * Left `undefined`, the `globalSetup` is derived from the desktop one: `obsidian-integration-testing`'s own module
   * and this package's `integration-test-vitest-global-setup` are swapped for their `after-layout-ready` twins. The
   * timing is an option of `createSetup`, so a module of the plugin's own (one with a `populate`, say) cannot be
   * re-timed from outside it, and the project is then left out. Write a twin of that module that passes
   * `pluginEnableTiming: 'after-layout-ready'` and name it here to bring the project back.
   */
  public desktopAfterLayoutReadyGlobalSetup: false | string[] | undefined;

  /**
   * The `integration-tests:desktop-performance` project, running the at-scale suites. It is declared for
   * every plugin even when there is no such suite yet — `passWithNoTests` makes an empty project free,
   * and the matching `test:integration:desktop:performance` script exists in every plugin built on this library.
   *
   * A plugin's `test:integration` aggregate leaves this project out on purpose, and it stays out even on a
   * machine with a desktop Obsidian set up. The reason is the fixture rather than the cost: a perf suite
   * needs its own generated, populated vault, sized through env vars, and the aggregate's small temporary
   * vault is the wrong one. The 600 s below is a timeout, not a duration — measured end to end, most perf
   * suites finish in seconds, and only one that generates tens of thousands of notes takes minutes.
   *
   * Its CDP transport's per-eval cap is raised to 600 s as well (the budget clears it by the usual
   * margin), because a perf suite's whole measurement is typically ONE long in-page evaluation, which the
   * transport's 30 s default killed as a bare `CDP command timed out … Runtime.evaluate` naming neither the
   * wait nor the assertion. Three plugins had each hand-written this raise in their own `editContext`
   * before it moved here. Unlike a raised desktop cap, which is a backstop rather than a budget a closure
   * may spend, this one IS a budget: `no-over-cap-wait-in-eval-in-obsidian` reads it for these files and
   * for no other.
   *
   * No routine command runs them, but two things do: a local release (`updateVersion`, through
   * `release-performance-check.ts`) runs `test:integration:desktop:performance` before tagging when a desktop
   * Obsidian is present, and a weekly sweep runs it in every plugin; the script is also how to reach them by hand.
   * Adding them to that aggregate is drift, not a gap to close.
   */
  public readonly desktopPerformance: ObsidianPluginVitestProjectConfig = {
    environment: 'node',
    environmentOptions: {
      obsidianTransport: {
        commandTimeoutInMilliseconds: PERFORMANCE_EVAL_CAP_IN_MILLISECONDS,
        type: 'obsidian-cdp'
      }
    },
    fileParallelism: false,
    globalSetup: [STALE_BUILD_GLOBAL_SETUP, 'obsidian-integration-testing/vitest-global-setup-plugin'],
    hookTimeout: PERFORMANCE_TIMEOUT_IN_MILLISECONDS,
    include: [DESKTOP_PERFORMANCE_TEST_FILES],
    name: 'integration-tests:desktop-performance',
    setupFiles: [...OBSIDIAN_SETUP_FILES],
    testTimeout: PERFORMANCE_TIMEOUT_IN_MILLISECONDS
  };

  /**
   * The unit test files that redefine `window`, `document`, `location` or `top`, which the `unit-tests`
   * project's VM pool cannot run.
   *
   * Under `pool: 'vmThreads'` those four are non-configurable properties of the VM global, so
   * `vi.stubGlobal('window', …)` or `Object.defineProperty(window, 'location', …)` throws
   * `Cannot redefine property`. That is JS semantics, not a bug to route around. Every other global stays
   * configurable and stubs normally.
   *
   * Push a file here and it leaves `unit-tests` for a sibling `unit-tests:global-stubs` project that is
   * identical except for the pool, which is the default one. A plugin's `test` and `test:coverage` scripts
   * name `unit-tests`, which also selects every `unit-tests:*` project, so the sibling runs and is covered
   * without a script change. It is emitted only when this list is non-empty.
   *
   * To keep a whole suite on the default pool instead, set `unitTests.pool` to `'forks'` and say why.
   */
  public readonly globalStubTestFiles: string[] = [];

  /**
   * The multiplier applied to a project's test budget to get its hook budget. A hook typically populates
   * and opens a vault, so it needs several times what a single test does.
   *
   * @default `4`
   */
  public readonly hookTimeoutMultiplier = HOOK_TIMEOUT_MULTIPLIER;

  /**
   * The `integration-tests:no-app` project, running the suites that need no Obsidian instance at all.
   */
  public readonly noApp: ObsidianPluginVitestProjectConfig = {
    environment: 'node',
    fileParallelism: false,
    hookTimeout: INTEGRATION_TEST_TIMEOUT_IN_MILLISECONDS * HOOK_TIMEOUT_MULTIPLIER,
    include: [NO_APP_TEST_FILES],
    name: 'integration-tests:no-app',
    testTimeout: INTEGRATION_TEST_TIMEOUT_IN_MILLISECONDS
  };

  /**
   * The per-eval cap the performance integration project gives its CDP transport, in milliseconds.
   *
   * @default `600000`
   */
  public readonly performanceEvalCapInMilliseconds = PERFORMANCE_EVAL_CAP_IN_MILLISECONDS;

  /**
   * The per-test budget of the performance integration project, in milliseconds. A performance vault is
   * pre-populated with tens of thousands of notes before Obsidian opens, so both its setup and its tests
   * need far more time than the regular integration projects.
   *
   * Like the regular budget, it CLEARS the project's per-eval cap
   * ({@link ObsidianPluginVitestConfigContext.performanceEvalCapInMilliseconds}) rather than matching it,
   * so an evaluation that outruns the cap reports itself instead of dying as vitest's anonymous timeout.
   *
   * @default `615000`
   */
  public readonly performanceTimeoutInMilliseconds = PERFORMANCE_TIMEOUT_IN_MILLISECONDS;

  /**
   * The reporters the run prints through.
   *
   * Pinned rather than left to vitest, which resolves an unset `reporters` differently for a developer
   * and for an AI coding session — see {@link DEFAULT_VITEST_REPORTERS} for the whole of why, and for
   * what it deliberately leaves to vitest 5 itself.
   *
   * Push onto it to add a reporter beside the pinned one.
   *
   * @default {@link DEFAULT_VITEST_REPORTERS}
   */
  public readonly reporters: ObsidianPluginVitestReporter[] = [...DEFAULT_VITEST_REPORTERS];

  /**
   * The `unit-tests` project, running the mocked-Obsidian suites in `jsdom`.
   */
  public readonly unitTests: ObsidianPluginVitestProjectConfig = {
    environment: 'jsdom',
    exclude: [...SHARED_EXCLUDE, INTEGRATION_TEST_FILES],
    // A threads/forks pool option that still reaches the worker under the VM pool below: measured
    // 2026-09-16, `process.execArgv` carries it and Node's own `localStorage` descriptor is gone, as it
    // is under `threads`. Without the flag the descriptor is back under both pools. See
    // `getUnitTestExecArgv` for why it is passed only where Node knows it.
    execArgv: getUnitTestExecArgv(),
    include: [UNIT_TEST_FILES],
    name: 'unit-tests',
    /*
     * The default pool constructs one jsdom per test file, and that construction, not the tests, was
     * the unit suite's cost: 67% of tracked time in `obsidian-dev-utils`' own suite. A VM pool builds
     * the jsdom once per worker and gives each file a fresh VM context, so per-file isolation holds.
     * Measured there on 2026-09-15: the jsdom project 36.06s -> 9.92s, `coverage/lcov.info`
     * byte-identical to the default pool's, and no DOM, `globalThis` or prototype state crossing files.
     * `isolate: false`, the other remedy vitest suggests, was slower (91.62s) and broke 68 tests.
     * The one cost is redefining `window`, `document`, `location` or `top`: see `globalStubTestFiles`.
     */
    pool: 'vmThreads',
    server: {
      // eslint-disable-next-line unicorn/name-replacements -- `deps` is declared by `vitest`; renaming it here would not match the API.
      deps: {
        inline: ['@mnaoumov', '@obsidian-typings']
      }
    },
    setupFiles: [
      'obsidian-test-mocks/vitest-setup',
      '@mnaoumov/obsidian-dev-toolkit/vitest-setup'
    ]
  };

  /**
   * Creates a new context seeded with the standard projects.
   */
  public constructor() {
    const obsidianVersion = process.env[OBSIDIAN_VERSION_ENV_VARIABLE_NAME];

    /*
     * A Linux CI runner (a GitHub Actions `ubuntu-*` one, say) has no `obsidian` on `PATH`, so every desktop suite
     * failed in setup with `Unable to locate Obsidian executable`. There the harness downloads the latest public
     * installer and app instead, and runs Electron without its sandbox, which a runner's user namespaces refuse.
     * Measured on GitHub Actions `ubuntu-24.04` (2026-12-07): 14 tests over the desktop and after-layout-ready
     * projects in 61 s, on a downloaded 1.15.1. Elsewhere nothing changes, since a developer's own Obsidian is the one
     * to test against. `editContext` can still replace these options, for a runner that has Obsidian installed.
     */
    if (isLinuxCiRunner()) {
      this.desktop.environmentOptions = {
        obsidianTransport: {
          obsidianInstallerVersion: PUBLIC_LATEST_OBSIDIAN_VERSION,
          obsidianVersion: obsidianVersion ?? PUBLIC_LATEST_OBSIDIAN_VERSION,
          shouldDisableSandbox: true,
          type: 'obsidian-cdp'
        }
      };
      return;
    }

    /*
     * Support is the range [latest public, latest catalyst] and BOTH ends must work, so the version
     * is a knob rather than a constant. The key is added ONLY when the variable is set: an explicit
     * `obsidianVersion` makes the harness resolve a concrete version and swap the asar, which is not what
     * an unpinned run does, so seeding a default here would change the behavior of every plugin.
     */
    if (obsidianVersion !== undefined) {
      this.desktop.environmentOptions = {
        obsidianTransport: {
          obsidianVersion,
          type: 'obsidian-cdp'
        }
      };
    }
  }
}

/**
 * Defines the vitest configuration for an Obsidian plugin.
 *
 * @param options - The options for defining the configuration.
 * @returns The vitest configuration.
 */
export function defineObsidianPluginVitestConfig(options: DefineObsidianPluginVitestConfigOptions = {}): ViteUserConfig {
  // A `vitest` / `@vitest/coverage-v8` pair at different versions fails here, naming the `npm install` line that fixes it.
  assertVitestPeerVersions({ callerName: 'defineObsidianPluginVitestConfig()' });

  const context = new ObsidianPluginVitestConfigContext();

  if (options.editContext) {
    options.editContext(context);
  }

  const customProjects = options.customProjects?.(context) ?? [];
  validateCustomProjects(customProjects);

  const unitTestsResolve = {
    alias: {
      obsidian: 'obsidian-test-mocks/obsidian'
    }
  };
  const globalStubTestFiles = [...context.globalStubTestFiles];
  const unitTests: ObsidianPluginVitestProjectConfig = globalStubTestFiles.length === 0
    ? context.unitTests
    : { ...context.unitTests, exclude: [...(context.unitTests.exclude ?? []), ...globalStubTestFiles] };
  const globalStubsProjects: TestProjectConfiguration[] = globalStubTestFiles.length === 0
    ? []
    : [{
      resolve: unitTestsResolve,
      test: {
        ...context.unitTests,
        include: globalStubTestFiles,
        name: UNIT_TEST_GLOBAL_STUBS_PROJECT_NAME,
        // The default pool, named rather than omitted so the spread above cannot carry the VM pool over.
        pool: 'forks'
      }
    }];

  /*
   * A plain object rather than `defineConfig(...)`, which is only an identity function for the types: calling it
   * made this module load `vitest/config`, and so made the `test-runners` barrel fail to load in a project
   * without `vitest`, an optional peer. `defineLibraryVitestConfig` in `@mnaoumov/typescript-dev-toolkit` returns
   * its configuration the same way.
   */
  return {
    plugins: [{
      configureVitest({ project, vitest }): void {
        // Vitest 5 applies VITEST_MAX_WORKERS after fileParallelism has limited the worker count.
        // Restore that limit on the resolved project, including custom projects that share a vault.
        if (isSerialProject(project)) {
          project.config.maxWorkers = 1;
        }

        const { sequence } = vitest.config;
        // The hook runs once per project, and a sequencer the caller or `--sequence.shuffle` picked stays.
        if (isDefaultSequencer(sequence.sequencer)) {
          sequence.sequencer = withSerialProjectOrder(sequence.sequencer);
        }
      },
      name: 'obsidian-dev-toolkit:serial-vitest-projects'
    }],
    test: {
      coverage: {
        exclude: context.coverageExclude,
        include: ['src/**/*.ts'],
        provider: 'v8',
        reporter: ['text', 'lcov', 'html'],
        reportsDirectory: './coverage'
      },
      exclude: [...SHARED_EXCLUDE],
      globals: false,
      /*
       * There is deliberately NO root-level `include` here, and restoring one breaks every project.
       * Under vitest 4 a project's own `include` replaced the root one, so a root
       * `include: [UNIT_TEST_FILES]` was merely redundant — the `unit-tests` project already declares
       * that same glob for itself. Under vitest 5 the project glob no longer replaces it, and
       * `src/**\/*.test.ts` is a superset of every project glob, so EVERY project collected EVERY test
       * file: unit suites ran in the CDP integration environment and died on `Failed to resolve entry
       * for package "obsidian"`, the screenshot-capture suites ran and rewrote checked-in PNGs, and the
       * android / demo-vault suites ran under the desktop transport. Measured in a consumer: the desktop
       * project collected 227 files instead of its own 105, and deleting this one line restored 105.
       */
      passWithNoTests: true,
      projects: [
        {
          resolve: unitTestsResolve,
          test: unitTests
        },
        { test: context.noApp },
        { test: context.desktop },
        ...getDesktopAfterLayoutReadyProjects(context),
        { test: context.desktopPerformance },
        { test: context.android },
        ...globalStubsProjects,
        ...customProjects
      ],
      reporters: [...context.reporters]
    }
  };
}

/**
 * Seeds the `data.json` of the plugin under test into the vault of a project, before Obsidian opens it, so the plugin
 * starts with those settings at its first load.
 *
 * A screenshot or film project uses it to keep a first-run notice off every frame, such as the core command replacement
 * offer, with the data `createAnsweredCoreCommandReplacementData` of `@mnaoumov/obsidian-lib` builds:
 *
 * ```ts
 * test: withPluginData({
 *   ...context.desktop,
 *   include: ['src/screenshots.desktop-capture.integration.test.ts'],
 *   name: 'capture-screenshots:desktop'
 * }, createAnsweredCoreCommandReplacementData(['note-composer']))
 * ```
 *
 * Only the vault-creating entry of `globalSetup` is swapped; the stale-build check and any other entry stay. A project
 * whose vault comes from a global setup of its own merges `getPluginDataPopulate` into that setup's `populate` instead.
 *
 * @param project - The complete project, with its final `environmentOptions` and `globalSetup`.
 * @param data - The `data.json` content.
 * @returns A copy of the project that seeds the data.
 * @throws If the project's `globalSetup` has no `obsidian-integration-testing/vitest-global-setup-plugin` entry.
 */
export function withPluginData(project: ObsidianPluginVitestProjectConfig, data: GenericObject): ObsidianPluginVitestProjectConfig {
  const globalSetup = [project.globalSetup ?? []].flat();
  // Thrown rather than skipped: the project would otherwise run silently without the data.
  if (!globalSetup.includes(DEFAULT_GLOBAL_SETUP)) {
    throw new Error(
      `withPluginData() replaces ${DEFAULT_GLOBAL_SETUP}, which globalSetup does not list: [${globalSetup.join(', ')}]. A global setup of the plugin's own seeds the data by merging getPluginDataPopulate() into its populate.`
    );
  }

  return {
    ...project,
    environmentOptions: {
      ...project.environmentOptions,
      [PLUGIN_DATA_ENVIRONMENT_OPTION_NAME]: data
    },
    globalSetup: globalSetup.map((entry) => entry === DEFAULT_GLOBAL_SETUP ? PLUGIN_DATA_GLOBAL_SETUP : entry)
  };
}

/**
 * Builds the `integration-tests:desktop:after-layout-ready` project from the edited desktop project, or nothing when
 * its `globalSetup` cannot be derived or was turned off.
 *
 * @param context - The vitest configuration context, after `editContext`.
 * @returns The project, or an empty list.
 */
function getDesktopAfterLayoutReadyProjects(context: ObsidianPluginVitestConfigContext): TestProjectConfiguration[] {
  const globalSetup = context.desktopAfterLayoutReadyGlobalSetup ?? toAfterLayoutReadyGlobalSetup(context.desktop.globalSetup);
  if (globalSetup === false) {
    return [];
  }

  return [{
    test: {
      ...context.desktop,
      globalSetup,
      name: DESKTOP_AFTER_LAYOUT_READY_PROJECT_NAME
    }
  }];
}

/**
 * Builds the `execArgv` of the unit projects: `--no-webstorage` where the running Node knows the flag, and
 * nothing where it does not.
 *
 * A worker refuses an `execArgv` flag its Node does not know, so on Node 24 — the current LTS, and what CI
 * runs for a plugin with no `.nvmrc` — an unconditional `--no-webstorage` killed every unit-test worker with
 * `ERR_WORKER_INVALID_EXEC_ARGV`. Such a Node needs no flag either: it installs no `localStorage` global
 * unless asked to, so jsdom's own is the one a test sees.
 *
 * The probe is `--webstorage`, not `--no-webstorage`: `process.allowedNodeEnvironmentFlags` lists a boolean
 * flag by its positive form only. Measured 2026-10-17: Node 26.10.0 answers `true` for `--webstorage` and
 * `false` for `--no-webstorage`, and Node 22.23.2 and 24.18.0 answer `false` for both, and throw
 * `ERR_WORKER_INVALID_EXEC_ARGV` for a worker given `--no-webstorage`.
 *
 * @returns The `execArgv` list.
 */
function getUnitTestExecArgv(): string[] {
  return process.allowedNodeEnvironmentFlags.has('--webstorage') ? ['--no-webstorage'] : [];
}

/**
 * Tells whether a sequencer is the one `vitest` uses when nobody picks another.
 *
 * It goes by the name, since importing the class would load `vitest`, an optional peer of the barrel this module is on.
 *
 * @param Sequencer - The sequencer `vitest` resolved.
 * @returns Whether it is the default one.
 */
function isDefaultSequencer(Sequencer: TestSequencerConstructor): Sequencer is typeof BaseSequencer {
  return Sequencer.name === DEFAULT_SEQUENCER_NAME;
}

/**
 * Tells whether the process runs on a Linux CI runner, where no desktop Obsidian is installed.
 *
 * `GITHUB_ACTIONS` is what GitHub sets; `CI` is what most other CI services set, GitHub included.
 *
 * @returns Whether the platform is Linux and a CI variable is set.
 */
function isLinuxCiRunner(): boolean {
  if (process.platform !== 'linux') {
    return false;
  }

  if (process.env['GITHUB_ACTIONS'] === 'true') {
    return true;
  }

  const ci = process.env['CI']?.toLowerCase();
  return ci !== undefined && ci !== '' && ci !== '0' && ci !== 'false';
}

/**
 * Tells whether the files of a project must not overlap. One worker alone does not say so: a small machine gives every
 * project one.
 *
 * @param project - The resolved project.
 * @returns Whether the project turns `fileParallelism` off.
 */
function isSerialProject(project: TestProject): boolean {
  // The runtime retains this input even though ResolvedConfig omits it from its type.
  const projectConfig: Pick<ObsidianPluginVitestProjectConfig, 'fileParallelism'> & typeof project.config = project.config;
  return projectConfig.fileParallelism === false;
}

/**
 * Puts the files of each serial project in one fixed order, the largest first, and leaves the other projects alone.
 *
 * It is the order `vitest` itself uses while it has no timings, so the one a fresh CI checkout gets. With timings of an
 * earlier run it orders the files by duration, and a failed one first. That shortens a parallel run, but the files of a
 * serial project share one Obsidian window and one vault, and what one file leaves there can break the next: the order
 * decides whether that shows. Ordered by local timings, it showed on CI alone, in the middle of a release.
 *
 * @param files - The test files of every project, in the order `vitest` chose.
 * @returns The files, with those of each serial project re-ordered within the places that project has.
 */
function sortSerialProjectFiles(files: readonly TestSpecification[]): TestSpecification[] {
  const serialFilesByProject = new Map<TestProject, TestSpecification[]>();
  for (const { project } of files) {
    if (!isSerialProject(project) || serialFilesByProject.has(project)) {
      continue;
    }

    const sizedFiles = files
      .filter((file) => file.project === project)
      .map((file) => ({ file, size: statSync(file.moduleId).size }));
    // By path where the sizes are equal, so the order never depends on the one `vitest` chose.
    sizedFiles.sort((a, b) => b.size - a.size || (a.file.moduleId < b.file.moduleId ? -1 : 1));
    serialFilesByProject.set(project, sizedFiles.map(({ file }) => file));
  }

  return files.map((file) => serialFilesByProject.get(file.project)?.shift() ?? file);
}

/**
 * Swaps each startup-timed global setup of a desktop project for its `after-layout-ready` twin.
 *
 * A module with no twin is a setup of the plugin's own, whose `createSetup` call fixes the timing out of reach, and
 * a list with no module to swap would run the plugin at startup under a name that says otherwise. Either way the
 * project is left out rather than run with the wrong timing.
 *
 * @param globalSetup - The desktop project's `globalSetup`.
 * @returns The swapped list, or `false` when it cannot be derived.
 */
function toAfterLayoutReadyGlobalSetup(globalSetup: ObsidianPluginVitestProjectConfig['globalSetup']): false | string[] {
  const entries = typeof globalSetup === 'string' ? [globalSetup] : globalSetup ?? [];
  let hasSwapped = false;
  const swapped: string[] = [];

  for (const entry of entries) {
    const twin = AFTER_LAYOUT_READY_GLOBAL_SETUPS.get(entry);
    if (twin !== undefined) {
      hasSwapped = true;
      swapped.push(twin);
    } else if (entry === STALE_BUILD_GLOBAL_SETUP) {
      swapped.push(entry);
    } else {
      return false;
    }
  }

  return hasSwapped ? swapped : false;
}

/**
 * Refuses a custom project that declares no `include` glob of its own.
 *
 * The root section deliberately declares no `include` (see the comment on it above), so a project that
 * declares none falls back to vitest's own default glob — which matches EVERY test file in the repo.
 * That project then runs the unit suites in an Obsidian environment, the android suites under the
 * desktop transport, and the `*-capture.` screenshot suites that open a window and rewrite checked-in
 * PNGs. A widened project is silent: it passes, slowly, having done all of that.
 *
 * Only a plain inline configuration can be checked here. A project named by a glob string, built by a
 * function, or awaited from a promise is resolved by vitest itself, out of this function's reach.
 *
 * @param customProjects - The projects returned by {@link DefineObsidianPluginVitestConfigOptions.customProjects}.
 */
function validateCustomProjects(customProjects: TestProjectConfiguration[]): void {
  for (const [index, customProject] of customProjects.entries()) {
    if (typeof customProject !== 'object' || 'then' in customProject) {
      continue;
    }

    const include = customProject.test?.include;

    if (include && include.length > 0) {
      continue;
    }

    const name = customProject.test?.name;
    const label = typeof name === 'string' ? name : name?.label ?? `at index ${String(index)}`;

    throw new Error(
      `The custom vitest project ${label} declares no \`test.include\`, so vitest falls back to its default glob and the project collects EVERY test file — including the \`*-capture.\` suites that rewrite checked-in screenshots. Declare an explicit \`include\`, or spread a standard project (\`...context.desktop\`) and override it.`
    );
  }
}

/**
 * Derives a sequencer that gives the files of the serial projects a fixed order, see {@link sortSerialProjectFiles}.
 *
 * @param Sequencer - The default sequencer of `vitest`.
 * @returns The derived sequencer.
 */
function withSerialProjectOrder(Sequencer: typeof BaseSequencer): TestSequencerConstructor {
  return class SerialProjectsSequencer extends Sequencer {
    /**
     * Sorts the test files.
     *
     * @param files - The test files of every project.
     * @returns The sorted files.
     */
    public override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
      return sortSerialProjectFiles(await super.sort(files));
    }
  };
}
