import { genericInHouseEslintRules } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/in-house-plugin';
import {
  describe,
  expect,
  it
} from 'vitest';

import {
  OBSIDIAN_DEV_TOOLKIT_ESLINT_PLUGIN_NAME,
  obsidianDevToolkitPlugin
} from './obsidian-dev-toolkit-plugin.ts';

describe('obsidianDevToolkitPlugin', () => {
  it('should be registered under the package name', () => {
    expect(OBSIDIAN_DEV_TOOLKIT_ESLINT_PLUGIN_NAME).toBe('obsidian-dev-toolkit');
  });

  it('should carry the Obsidian rules alone', () => {
    expect(Object.keys(obsidianDevToolkitPlugin.rules ?? {}).sort()).toEqual([
      'code-block-language-prefix',
      'command-name-as-code-in-ui',
      'community-commands-from-plugin-base',
      'core-command-replacement-default-off',
      'deprecated-plugin-notice-only',
      'docs-build-in-ci',
      'manifest-description',
      'manifest-funding-url',
      'manifest-id',
      'manifest-name',
      'no-bare-code-element',
      'no-bare-vault-set-config',
      'no-create-element',
      'no-dispatch-input-on-other-triggers',
      'no-dynamic-node-builtin-import',
      'no-hand-made-notice-button',
      'no-local-obsidian-internals',
      'no-monkey-around-import',
      'no-over-cap-wait-in-eval-in-obsidian',
      'no-raw-notice',
      'no-read-only-copyable-text-input',
      'no-split-sentence-locale-keys',
      'no-stale-modal-close-selector',
      'no-untrusted-input-events',
      'no-user-facing-frontmatter',
      'no-vault-walk-before-metadata-cache-ready',
      'note-settings-under-plugin-key',
      'pages-deploy-own-job',
      'plugin-name-as-code',
      'plugin-name-as-code-in-ui',
      'plugin-package-json-description',
      'prefer-active-window',
      'prefer-component-ex',
      'prefer-core-command-replacement-component',
      'prefer-for-each-window',
      'prefer-path-settings',
      'prefer-view-of-type',
      'release-runs-integration-tests',
      'require-component-suffix',
      'require-plugin-api-contract-schemas',
      'workaround-canary'
    ]);
  });

  it('should not carry any generic rule', () => {
    for (const ruleName of Object.keys(genericInHouseEslintRules)) {
      expect(obsidianDevToolkitPlugin.rules?.[ruleName]).toBeUndefined();
    }
  });
});
