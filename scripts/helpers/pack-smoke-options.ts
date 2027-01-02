/**
 * @file
 *
 * What the pack smoke accepts of this package: how its bins run, and which modules need an optional peer. The smoke
 * (`scripts/smoke-pack.ts`) reads it against the installed tarball, and `pack-smoke-options.test.ts` against the sources.
 */

import type { SmokePackOptions } from '@mnaoumov/typescript-dev-toolkit/pack-smoke';

// These commands have no `--help`, so an unknown option proves the bin loads and parses its arguments, with no side
// effect: run with no arguments, `deploy-to-device` calls `adb`, `encode-demo-films` encodes the `demo-films` folder and
// `start-obsidian-for-debugging` launches Obsidian.
const BINS_WITHOUT_HELP = [
  'check-plugin',
  'deploy-to-device',
  'encode-demo-films',
  'generate-coverage-badge',
  'generate-vscode-debug-config',
  'start-obsidian-for-debugging',
  'update-workflow-pins',
  'write-release-notes'
];

/**
 * The options `scripts/smoke-pack.ts` runs `smokePack` with.
 */
export const PACK_SMOKE_OPTIONS = {
  bins: BINS_WITHOUT_HELP.map((name) => ({
    arguments: ['--pack-smoke-unknown-option'],
    expectedExitCode: 1,
    name
  })),
  installedOptionalPeers: [
    {
      name: 'svelte',
      reason: '@mnaoumov/typescript-dev-toolkit, a dependency, depends on esbuild-svelte and svelte-check, which peer on it'
    }
  ],
  // A test setup module's whole job is its test runner or the integration harness, so it cannot load without it.
  peerBoundModules: [
    'demo-vault-buttons',
    'demo-vault-coverage',
    'integration-test-after-layout-ready-vitest-global-setup',
    'integration-test-setup',
    'integration-test-vitest-global-setup',
    'jest-setup',
    'test-runners/after-layout-ready-vitest-global-setup',
    'test-runners/clear-leftover-notices-vitest-setup',
    'test-runners/integration-test-plugin',
    'test-runners/plugin-data-vitest-global-setup',
    'vitest-setup'
  ]
} as const satisfies SmokePackOptions;
