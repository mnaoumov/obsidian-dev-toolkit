/**
 * @file
 *
 * The markdownlint-cli2 configuration of an Obsidian plugin: the generic one from `@mnaoumov/typescript-dev-toolkit`,
 * plus the Obsidian rules of this package.
 */

import type { MarkdownlintCli2ConfigurationSchema as MarkdownlintCli2ConfigSchema } from '@mnaoumov/typescript-dev-toolkit/linters/markdownlint-types/@types/markdownlint-cli2-config-schema';

import { obsidianDevUtilsConfig } from '@mnaoumov/typescript-dev-toolkit/linters/markdownlint-cli2-config';

import {
  COMMAND_NAME_AS_CODE_RULE_NAME,
  commandNameAsCodeRule
} from './markdownlint-rules/command-name-as-code.ts';
import {
  HOTKEY_AS_CODE_RULE_NAME,
  hotkeyAsCodeRule
} from './markdownlint-rules/hotkey-as-code.ts';
import {
  MOBILE_SCREENSHOT_STATUS_BAR_RULE_NAME,
  mobileScreenshotStatusBarRule
} from './markdownlint-rules/mobile-screenshot-status-bar.ts';
import {
  NO_USER_FACING_FRONTMATTER_RULE_NAME,
  noUserFacingFrontmatterRule
} from './markdownlint-rules/no-user-facing-frontmatter.ts';
import {
  PLUGIN_NAME_AS_CODE_RULE_NAME,
  pluginNameAsCodeRule
} from './markdownlint-rules/plugin-name-as-code.ts';
import {
  PLUGIN_README_DESCRIPTION_RULE_NAME,
  pluginReadmeDescriptionRule
} from './markdownlint-rules/plugin-readme-description.ts';
import {
  PLUGIN_README_SHAPE_RULE_NAME,
  pluginReadmeShapeRule
} from './markdownlint-rules/plugin-readme-shape.ts';
import {
  TOOL_NAME_AS_CODE_RULE_NAME,
  toolNameAsCodeRule
} from './markdownlint-rules/tool-name-as-code.ts';

/**
 * The markdownlint-cli2 configuration of an Obsidian plugin.
 */
export const obsidianMarkdownlintCli2Config: MarkdownlintCli2ConfigSchema = {
  ...obsidianDevUtilsConfig,
  config: {
    ...obsidianDevUtilsConfig.config,
    // Markdownlint would enable an unlisted custom rule anyway; it is listed so a repository that needs names the
    // shared list lacks overrides this one key with `{ additionalPluginNames: [...] }` in its own
    // `scripts/markdownlint-cli2-config.ts`, and one whose own name is an ordinary word with
    // `{ excludedPluginNames: [...] }`. `npm run lint:md:fix` fixes what it reports. `command-name-as-code` takes the
    // same two options, plus `additionalCommandNames` / `excludedCommandNames`.
    [COMMAND_NAME_AS_CODE_RULE_NAME]: true,
    [HOTKEY_AS_CODE_RULE_NAME]: true,
    // Checks only a plugin's repository-root README.md, and through it every committed
    // `images/screenshots/screenshot-mobile-*.png`. A frame it misreads goes in `{ excludedFiles: [...] }`.
    [MOBILE_SCREENSHOT_STATUS_BAR_RULE_NAME]: true,
    // User-facing text says "properties"; "frontmatter" only for the raw YAML block, code and the API. A repository
    // whose text is about the raw YAML overrides this key with `{ allowedPhrases: [...] }`, and skips a file with
    // `{ excludedFiles: [...] }`; `AGENTS.md`, `CHANGELOG.md`, `CLAUDE.md` and the agent topic files under `docs/agents/`
    // and `.agents/docs/` are skipped already.
    [NO_USER_FACING_FRONTMATTER_RULE_NAME]: true,
    [PLUGIN_NAME_AS_CODE_RULE_NAME]: true,
    // Checks only a plugin's repository-root README.md: its one-line description under the H1 must equal
    // `manifest.json` `description` once Markdown markup is read as plain text.
    [PLUGIN_README_DESCRIPTION_RULE_NAME]: true,
    // Checks only a plugin's repository-root README.md, and its skeleton only once it has a `## Quick start` section. A
    // plugin exempt from the Documentation list's debugging entry overrides this key with
    // `{ requiresDebuggingEntry: false }`.
    [PLUGIN_README_SHAPE_RULE_NAME]: true,
    [TOOL_NAME_AS_CODE_RULE_NAME]: true
  },
  customRules: [
    ...(obsidianDevUtilsConfig.customRules ?? []),
    commandNameAsCodeRule,
    hotkeyAsCodeRule,
    mobileScreenshotStatusBarRule,
    noUserFacingFrontmatterRule,
    pluginNameAsCodeRule,
    pluginReadmeDescriptionRule,
    pluginReadmeShapeRule,
    toolNameAsCodeRule
  ]
};
