import {
  DEFAULT_VITEST_TEST_EXCLUDE,
  defineLibraryVitestConfig
} from '@mnaoumov/typescript-dev-toolkit/test-runners/vitest-config';
// eslint-disable-next-line import-x/no-nodejs-modules -- Vitest configuration runs in Node and reads the bulk worker budget.
import process from 'node:process';

const ESLINT_TYPECHECK_TEST_FILES = 'src/linters/eslint-rules/*.test.ts';
const INTEGRATION_TEST_FILES = 'src/**/*.integration.test.ts';
// The suites that load a build in a real Obsidian, which CI does not have.
const OBSIDIAN_INTEGRATION_TEST_FILES = 'src/**/*.obsidian.integration.test.ts';
// The suites that switch the desktop window to the mobile layout, which reloads it under any other suite of the project.
const MOBILE_LAYOUT_TEST_FILES = 'src/**/*.mobile-layout.obsidian.integration.test.ts';

// Every `@typescript-eslint/rule-tester` case builds a type-aware program, so these run one file at a time in a
// shared worker; see docs/agents/unit-tests.md on why a timeout here is machine load rather than a broken rule.
const ESLINT_TYPECHECK_GROUP_ORDER = 1;
// The first case of a type-aware file pays the cold program build: about 9 s on an idle machine, past 60 s under a
// loaded bulk run. Keep the budget here: a per-file `vi.setConfig({ testTimeout })` overrides it.
const ESLINT_TYPECHECK_TIMEOUT_IN_MILLISECONDS = 180_000;
const BIG_TIMEOUT_IN_MILLISECONDS = 30_000;
// Driving an emulator over Appium is slower than the desktop path; the global setup boots it, hence the hook budget.
const ANDROID_TIMEOUT_IN_MILLISECONDS = 60_000;
const ANDROID_HOOK_TIMEOUT_IN_MILLISECONDS = 600_000;

// Some tests here load `@mnaoumov/obsidian-lib` modules, which import `obsidian`: the mocks stand in for it.
const SHARED_RESOLVE = {
  alias: {
    obsidian: 'obsidian-test-mocks/obsidian'
  }
};

const SHARED_SERVER = {
  // eslint-disable-next-line unicorn/name-replacements -- `deps` is a Vitest config key.
  deps: {
    inline: ['@obsidian-typings', '@mnaoumov/typescript-dev-toolkit', '@mnaoumov/typescript-lib']
  }
};

const config = defineLibraryVitestConfig({
  projects: [
    {
      resolve: SHARED_RESOLVE,
      test: {
        environment: 'node',
        exclude: [...DEFAULT_VITEST_TEST_EXCLUDE, INTEGRATION_TEST_FILES, ESLINT_TYPECHECK_TEST_FILES],
        include: ['src/**/*.test.ts'],
        name: 'unit-tests',
        server: SHARED_SERVER,
        setupFiles: [],
        // Several cases do real work (a bundler transform, a whole demo vault): under 5 s idle, past 9 s under a
        // loaded bulk run, where the default 5 s failed the release preflight on a different case each run.
        testTimeout: BIG_TIMEOUT_IN_MILLISECONDS
      }
    },
    {
      resolve: SHARED_RESOLVE,
      test: {
        environment: 'node',
        exclude: [...DEFAULT_VITEST_TEST_EXCLUDE],
        include: [ESLINT_TYPECHECK_TEST_FILES],
        isolate: false,
        maxWorkers: 1,
        name: 'unit-tests:eslint-typecheck',
        sequence: {
          groupOrder: ESLINT_TYPECHECK_GROUP_ORDER
        },
        server: SHARED_SERVER,
        setupFiles: [],
        testTimeout: ESLINT_TYPECHECK_TIMEOUT_IN_MILLISECONDS
      }
    },
    {
      resolve: SHARED_RESOLVE,
      test: {
        environment: 'node',
        exclude: [...DEFAULT_VITEST_TEST_EXCLUDE, OBSIDIAN_INTEGRATION_TEST_FILES],
        include: [INTEGRATION_TEST_FILES],
        name: 'integration-tests',
        server: SHARED_SERVER,
        setupFiles: [],
        testTimeout: BIG_TIMEOUT_IN_MILLISECONDS
      }
    },
    {
      test: {
        environment: 'node',
        exclude: [...DEFAULT_VITEST_TEST_EXCLUDE, MOBILE_LAYOUT_TEST_FILES],
        fileParallelism: false,
        // An empty vault in an owned Obsidian: each case installs the plugin it built itself.
        globalSetup: ['obsidian-integration-testing/vitest-global-setup-no-plugin'],
        hookTimeout: BIG_TIMEOUT_IN_MILLISECONDS,
        include: [OBSIDIAN_INTEGRATION_TEST_FILES],
        // Not `integration-tests:obsidian`: `test:integration` selects `integration-tests:*` too, and CI runs it.
        name: 'obsidian-integration-tests',
        server: SHARED_SERVER,
        setupFiles: ['obsidian-integration-testing/vitest-setup', './src/test-runners/clear-leftover-notices-vitest-setup.ts'],
        testTimeout: BIG_TIMEOUT_IN_MILLISECONDS
      }
    },
    {
      test: {
        environment: 'node',
        exclude: [...DEFAULT_VITEST_TEST_EXCLUDE],
        fileParallelism: false,
        globalSetup: ['obsidian-integration-testing/vitest-global-setup-no-plugin'],
        hookTimeout: BIG_TIMEOUT_IN_MILLISECONDS,
        include: [MOBILE_LAYOUT_TEST_FILES],
        // Under the desktop project's name, so `test:integration:obsidian` runs it too.
        name: 'obsidian-integration-tests:mobile-layout',
        server: SHARED_SERVER,
        setupFiles: ['obsidian-integration-testing/vitest-setup'],
        // Each switch of the layout reloads the window.
        testTimeout: ANDROID_TIMEOUT_IN_MILLISECONDS
      }
    },
    {
      test: {
        environment: 'node',
        // The same suites on Obsidian Mobile: the harness starts Appium and boots the emulator itself.
        environmentOptions: {
          obsidianTransport: {
            appiumUrl: 'http://localhost:4723',
            avdName: 'obsidian_test',
            type: 'obsidian-android-appium'
          }
        },
        exclude: [...DEFAULT_VITEST_TEST_EXCLUDE, MOBILE_LAYOUT_TEST_FILES],
        fileParallelism: false,
        globalSetup: ['obsidian-integration-testing/vitest-global-setup-no-plugin'],
        hookTimeout: ANDROID_HOOK_TIMEOUT_IN_MILLISECONDS,
        include: [OBSIDIAN_INTEGRATION_TEST_FILES],
        // Not `obsidian-integration-tests:android`: the desktop script's `test()` selects `<name>:*` too.
        name: 'obsidian-android-integration-tests',
        server: SHARED_SERVER,
        setupFiles: ['obsidian-integration-testing/vitest-setup', './src/test-runners/clear-leftover-notices-vitest-setup.ts'],
        testTimeout: ANDROID_TIMEOUT_IN_MILLISECONDS
      }
    },
    {
      test: {
        environment: 'node',
        exclude: [...DEFAULT_VITEST_TEST_EXCLUDE],
        // The build and test scripts' own helpers; outside `src/`, so outside the coverage gate.
        include: ['scripts/**/*.test.ts'],
        name: 'unit-tests:scripts',
        setupFiles: []
      }
    }
  ]
});

const vitestConfig = {
  ...config,
  test: {
    ...config.test,
    ...(process.env['BULK_CORES'] !== undefined && { maxWorkers: Number(process.env['BULK_CORES']) })
  }
};

export default vitestConfig;
