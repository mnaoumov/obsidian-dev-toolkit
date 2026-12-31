/**
 * @file
 *
 * ESLint plugin carrying the Obsidian-specific in-house rules.
 */
import type { ESLint } from 'eslint';

import { codeBlockLanguagePrefix } from './code-block-language-prefix.ts';
import { commandNameAsCodeInUi } from './command-name-as-code-in-ui.ts';
import { communityCommandsFromPluginBase } from './community-commands-from-plugin-base.ts';
import { coreCommandReplacementDefaultOff } from './core-command-replacement-default-off.ts';
import { deprecatedPluginNoticeOnly } from './deprecated-plugin-notice-only.ts';
import { docsBuildInCi } from './docs-build-in-ci.ts';
import { manifestDescription } from './manifest-description.ts';
import { manifestFundingUrl } from './manifest-funding-url.ts';
import { manifestId } from './manifest-id.ts';
import { manifestName } from './manifest-name.ts';
import { noBareCodeElement } from './no-bare-code-element.ts';
import { noBareVaultSetConfig } from './no-bare-vault-set-config.ts';
import { noCreateElement } from './no-create-element.ts';
import { noDispatchInputOnOtherTriggers } from './no-dispatch-input-on-other-triggers.ts';
import { noDynamicNodeBuiltinImport } from './no-dynamic-node-builtin-import.ts';
import { noHandMadeNoticeButton } from './no-hand-made-notice-button.ts';
import { noLocalObsidianInternals } from './no-local-obsidian-internals.ts';
import { noMonkeyAroundImport } from './no-monkey-around-import.ts';
import { noOverCapWaitInEvalInObsidian } from './no-over-cap-wait-in-eval-in-obsidian.ts';
import { noRawNotice } from './no-raw-notice.ts';
import { noReadOnlyCopyableTextInput } from './no-read-only-copyable-text-input.ts';
import { noSplitSentenceLocaleKeys } from './no-split-sentence-locale-keys.ts';
import { noStaleModalCloseSelector } from './no-stale-modal-close-selector.ts';
import { noUntrustedInputEvents } from './no-untrusted-input-events.ts';
import { noUserFacingFrontmatter } from './no-user-facing-frontmatter.ts';
import { noVaultWalkBeforeMetadataCacheReady } from './no-vault-walk-before-metadata-cache-ready.ts';
import { noteSettingsUnderPluginKey } from './note-settings-under-plugin-key.ts';
import { pagesDeployOwnJob } from './pages-deploy-own-job.ts';
import { pluginNameAsCodeInUi } from './plugin-name-as-code-in-ui.ts';
import { pluginNameAsCode } from './plugin-name-as-code.ts';
import { pluginPackageJsonDescription } from './plugin-package-json-description.ts';
import { preferActiveWindow } from './prefer-active-window.ts';
import { preferComponentEx } from './prefer-component-ex.ts';
import { preferCoreCommandReplacementComponent } from './prefer-core-command-replacement-component.ts';
import { preferForEachWindow } from './prefer-for-each-window.ts';
import { preferPathSettings } from './prefer-path-settings.ts';
import { preferViewOfType } from './prefer-view-of-type.ts';
import { releaseRunsIntegrationTests } from './release-runs-integration-tests.ts';
import { requireComponentSuffix } from './require-component-suffix.ts';
import { requirePluginApiContractSchemas } from './require-plugin-api-contract-schemas.ts';
import { workaroundCanary } from './workaround-canary.ts';

/**
 * The namespace the Obsidian in-house rules are registered under: the name of the package that defines them. The
 * generic rules live beside them under `typescript-dev-toolkit`, as a plugin of their own.
 */
export const OBSIDIAN_DEV_TOOLKIT_ESLINT_PLUGIN_NAME = 'obsidian-dev-toolkit';

/**
 * ESLint plugin carrying the Obsidian in-house rules, registered under {@link OBSIDIAN_DEV_TOOLKIT_ESLINT_PLUGIN_NAME}.
 */
export const obsidianDevToolkitPlugin: ESLint.Plugin = {
  rules: {
    'code-block-language-prefix': codeBlockLanguagePrefix,
    'command-name-as-code-in-ui': commandNameAsCodeInUi,
    'community-commands-from-plugin-base': communityCommandsFromPluginBase,
    'core-command-replacement-default-off': coreCommandReplacementDefaultOff,
    'deprecated-plugin-notice-only': deprecatedPluginNoticeOnly,
    'docs-build-in-ci': docsBuildInCi,
    'manifest-description': manifestDescription,
    'manifest-funding-url': manifestFundingUrl,
    'manifest-id': manifestId,
    'manifest-name': manifestName,
    'no-bare-code-element': noBareCodeElement,
    'no-bare-vault-set-config': noBareVaultSetConfig,
    'no-create-element': noCreateElement,
    'no-dispatch-input-on-other-triggers': noDispatchInputOnOtherTriggers,
    'no-dynamic-node-builtin-import': noDynamicNodeBuiltinImport,
    'no-hand-made-notice-button': noHandMadeNoticeButton,
    'no-local-obsidian-internals': noLocalObsidianInternals,
    'no-monkey-around-import': noMonkeyAroundImport,
    'no-over-cap-wait-in-eval-in-obsidian': noOverCapWaitInEvalInObsidian,
    'no-raw-notice': noRawNotice,
    'no-read-only-copyable-text-input': noReadOnlyCopyableTextInput,
    'no-split-sentence-locale-keys': noSplitSentenceLocaleKeys,
    'no-stale-modal-close-selector': noStaleModalCloseSelector,
    'no-untrusted-input-events': noUntrustedInputEvents,
    'no-user-facing-frontmatter': noUserFacingFrontmatter,
    'no-vault-walk-before-metadata-cache-ready': noVaultWalkBeforeMetadataCacheReady,
    'note-settings-under-plugin-key': noteSettingsUnderPluginKey,
    'pages-deploy-own-job': pagesDeployOwnJob,
    'plugin-name-as-code': pluginNameAsCode,
    'plugin-name-as-code-in-ui': pluginNameAsCodeInUi,
    'plugin-package-json-description': pluginPackageJsonDescription,
    'prefer-active-window': preferActiveWindow,
    'prefer-component-ex': preferComponentEx,
    'prefer-core-command-replacement-component': preferCoreCommandReplacementComponent,
    'prefer-for-each-window': preferForEachWindow,
    'prefer-path-settings': preferPathSettings,
    'prefer-view-of-type': preferViewOfType,
    'release-runs-integration-tests': releaseRunsIntegrationTests,
    'require-component-suffix': requireComponentSuffix,
    'require-plugin-api-contract-schemas': requirePluginApiContractSchemas,
    'workaround-canary': workaroundCanary
  }
};
