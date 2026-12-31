/**
 * @file
 *
 * Checks of the Obsidian layer's rule settings in the resolved `ESLint` configuration.
 */

import dedent from 'dedent';
import { ESLint } from 'eslint';
import {
  describe,
  expect,
  it
} from 'vitest';

import { defineEslintConfigs } from './eslint-config.ts';

// Resolving the full type-aware configuration can take longer on a one-core bulk worker.
const CONFIG_TIMEOUT_IN_MILLISECONDS = 60_000;

describe('defineEslintConfigs', () => {
  it.each(['src/main.ts', 'src/main.test.ts', 'scripts/build.ts'])('names registerDisposable in no-direct-dispose-call reports for %s', async (filePath) => {
    const eslint = new ESLint({ overrideConfig: defineEslintConfigs(), overrideConfigFile: true });
    const config: unknown = await eslint.calculateConfigForFile(filePath);
    expect(config).toHaveProperty(['rules', 'typescript-dev-toolkit/no-direct-dispose-call'], [2, { registerHelperName: 'registerDisposable' }]);
  }, CONFIG_TIMEOUT_IN_MILLISECONDS);

  it.each(['src/main.ts', 'src/foo.obsidian.integration.test.ts', 'scripts/build.ts'])(
    'skips evalInObsidian and pollInObsidian callbacks in prefer-noop-async for %s',
    async (filePath) => {
      const eslint = new ESLint({ overrideConfig: defineEslintConfigs(), overrideConfigFile: true });
      const config: unknown = await eslint.calculateConfigForFile(filePath);
      expect(config).toHaveProperty(['rules', 'typescript-dev-toolkit/prefer-noop-async'], [2, { ignoreInsideCallsTo: ['evalInObsidian', 'pollInObsidian'] }]);
    },
    CONFIG_TIMEOUT_IN_MILLISECONDS
  );

  it.each([
    ['demo-vault/_assets/CodeScriptToolkit/demoSetup.ts', 0],
    ['demo-vault/_assets/CodeScriptToolkit/startup.ts', 0],
    ['src/main.ts', 2]
  ])('sets prefer-dedent for %s to severity %i', async (filePath, severity) => {
    const eslint = new ESLint({ overrideConfig: defineEslintConfigs(), overrideConfigFile: true });
    const config: unknown = await eslint.calculateConfigForFile(filePath);
    expect(config).toHaveProperty(['rules', 'typescript-dev-toolkit/prefer-dedent', 0], severity);
  }, CONFIG_TIMEOUT_IN_MILLISECONDS);

  it.each([
    ['demo-vault/_assets/CodeScriptToolkit/demoSetup.ts', 0],
    ['demo-vault/_assets/CodeScriptToolkit/startup.ts', 0],
    ['src/main.ts', 2]
  ])('sets no-raw-notice for %s to severity %i', async (filePath, severity) => {
    const eslint = new ESLint({ overrideConfig: defineEslintConfigs(), overrideConfigFile: true });
    const config: unknown = await eslint.calculateConfigForFile(filePath);
    expect(config).toHaveProperty(['rules', 'obsidian-dev-toolkit/no-raw-notice', 0], severity);
  }, CONFIG_TIMEOUT_IN_MILLISECONDS);

  it.each([
    ['src/foo.obsidian.integration.test.ts', 0],
    ['src/foo.test.ts', 2],
    ['src/main.ts', 2]
  ])('sets no-optional-chaining-on-undeclared-variable for %s to severity %i', async (filePath, severity) => {
    const eslint = new ESLint({ overrideConfig: defineEslintConfigs(), overrideConfigFile: true });
    const config: unknown = await eslint.calculateConfigForFile(filePath);
    expect(config).toHaveProperty(['rules', 'unicorn/no-optional-chaining-on-undeclared-variable', 0], severity);
  }, CONFIG_TIMEOUT_IN_MILLISECONDS);

  it.each(['src/foo.obsidian.integration.test.ts', 'src/foo-capture.integration.test.ts'])(
    'turns no-bare-vault-set-config on for %s',
    async (filePath) => {
      const eslint = new ESLint({ overrideConfig: defineEslintConfigs(), overrideConfigFile: true });
      const config: unknown = await eslint.calculateConfigForFile(filePath);
      expect(config).toHaveProperty(['rules', 'obsidian-dev-toolkit/no-bare-vault-set-config', 0], 2);
    },
    CONFIG_TIMEOUT_IN_MILLISECONDS
  );

  it.each(['src/foo.test.ts', 'src/main.ts'])('leaves no-bare-vault-set-config off for %s', async (filePath) => {
    const eslint = new ESLint({ overrideConfig: defineEslintConfigs(), overrideConfigFile: true });
    const config: unknown = await eslint.calculateConfigForFile(filePath);
    expect(config).not.toHaveProperty(['rules', 'obsidian-dev-toolkit/no-bare-vault-set-config']);
  }, CONFIG_TIMEOUT_IN_MILLISECONDS);

  it.each(['src/foo.desktop.integration.test.ts', 'src/main.ts', 'scripts/vitest-setup.ts'])(
    'turns no-stale-modal-close-selector on for %s',
    async (filePath) => {
      const eslint = new ESLint({ overrideConfig: defineEslintConfigs(), overrideConfigFile: true });
      const config: unknown = await eslint.calculateConfigForFile(filePath);
      expect(config).toHaveProperty(['rules', 'obsidian-dev-toolkit/no-stale-modal-close-selector', 0], 2);
    },
    CONFIG_TIMEOUT_IN_MILLISECONDS
  );

  it.each(['.github/workflows/build-pages.yml', '.github/workflows/build-pages.yaml'])(
    'reports deploy-pages in the upload job of %s, and nothing else, through the whole config',
    async (filePath) => {
      const eslint = new ESLint({ overrideConfig: defineEslintConfigs(), overrideConfigFile: true });
      const workflow = dedent`
        jobs:
          build:
            steps:
              - uses: actions/upload-pages-artifact@v5
              - uses: actions/deploy-pages@v5\n
      `;
      const [result] = await eslint.lintText(workflow, { filePath });
      expect(result?.messages.map(({ line, ruleId, severity }) => ({ line, ruleId, severity }))).toEqual([
        { line: 5, ruleId: 'obsidian-dev-toolkit/pages-deploy-own-job', severity: 2 }
      ]);
    },
    CONFIG_TIMEOUT_IN_MILLISECONDS
  );

  it('reports inputs passed to a boolean reusable-workflow input under a push trigger, through the whole config', async () => {
    const eslint = new ESLint({ overrideConfig: defineEslintConfigs(), overrideConfigFile: true });
    const workflow = dedent`
      on: [push, workflow_dispatch]
      jobs:
        release:
          uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-release.yml@16.2.0
          with:
            dry-run: \${{ inputs.dry-run }}\n
    `;
    const [result] = await eslint.lintText(workflow, { filePath: '.github/workflows/release.yml' });
    expect(result?.messages.map(({ line, ruleId, severity }) => ({ line, ruleId, severity }))).toEqual([
      { line: 6, ruleId: 'obsidian-dev-toolkit/no-dispatch-input-on-other-triggers', severity: 2 }
    ]);
  }, CONFIG_TIMEOUT_IN_MILLISECONDS);

  it('reports an axios import and allows a moment type import, through the core rule', async () => {
    const eslint = new ESLint({
      overrideConfig: [
        ...defineEslintConfigs(),
        // `no-restricted-imports` needs no type information, and the shared config's `projectService` built the whole
        // repository's program for this one lint: 81-118 s under load, past the case's budget.
        { languageOptions: { parserOptions: { projectService: false } } }
      ],
      overrideConfigFile: true,
      ruleFilter: ({ ruleId }): boolean => ruleId.endsWith('no-restricted-imports')
    });
    const [result] = await eslint.lintText('import type { Moment } from \'moment\';\nimport axios from \'axios\';\n', { filePath: 'src/linters/plugin-names.ts' });
    expect(result?.messages.map(({ line, ruleId, severity }) => ({ line, ruleId, severity }))).toEqual([
      { line: 2, ruleId: 'no-restricted-imports', severity: 2 }
    ]);
  }, CONFIG_TIMEOUT_IN_MILLISECONDS);
});
