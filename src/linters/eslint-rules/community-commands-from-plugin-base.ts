/**
 * @file
 *
 * ESLint rule: community-commands-from-plugin-base
 *
 * `PluginBase` of `@mnaoumov/obsidian-lib` 15 registers `Report a bug`, `Request a feature` and `Start a discussion`
 * for a plugin that names its GitHub repository in `getGitHubRepo()`. A plugin that registers one by hand offers that
 * one alone, or registers its command id twice. In a plugin's source the rule reports:
 *
 * - a class extending `PluginBase` that has no `getGitHubRepo()` method;
 * - a `new` of one of the three handlers (`COMMUNITY_COMMAND_HANDLER_NAMES`).
 *
 * A plugin with no GitHub repository says so by returning `null`. A repository without one of the forms, or without
 * Discussions, turns that command off with `hasBugReportForm()`, `hasFeatureRequestForm()` or `hasDiscussions()`.
 *
 * A file outside any plugin, or in a plugin whose `manifest.json` marks it deprecated, is never reported: a deprecated
 * plugin keeps only the notice pointing at its successor. Detection reads syntax only, by the imported name.
 */

import type { Rule } from 'eslint';
import type {
  ClassDeclaration,
  ClassExpression,
  Expression,
  ImportDeclaration,
  NewExpression,
  Super
} from 'estree';

import {
  findPluginRoot,
  isDeprecatedPlugin
} from './deprecated-plugin-notice-only.ts';

/**
 * Message ID reported for a community command handler registered by hand.
 */
export const HAND_REGISTERED_MESSAGE_ID = 'handRegisteredCommunityCommand';

/**
 * Message ID reported for a `PluginBase` subclass that does not name its GitHub repository.
 */
export const MISSING_REPO_MESSAGE_ID = 'missingGitHubRepo';

/**
 * The `@mnaoumov/obsidian-lib` command handlers `PluginBase` registers.
 */
export const COMMUNITY_COMMAND_HANDLER_NAMES: readonly string[] = [
  'OpenBugReportCommandHandler',
  'OpenDiscussionCommandHandler',
  'OpenFeatureRequestCommandHandler'
];

const OBSIDIAN_LIB_PACKAGE_NAME = '@mnaoumov/obsidian-lib';
const PLUGIN_BASE_NAME = 'PluginBase';
const GET_GITHUB_REPO_METHOD_NAME = 'getGitHubRepo';

/**
 * ESLint rule requiring a plugin to take its community commands from `PluginBase`.
 */
export const communityCommandsFromPluginBase: Rule.RuleModule = {
  create(context) {
    const pluginRoot = findPluginRoot(context.filename);
    if (pluginRoot === null || isDeprecatedPlugin(pluginRoot)) {
      return {};
    }

    const importedNameByLocalName = new Map<string, string>();

    function getImportedName(node: Expression | null | Super | undefined): null | string {
      return node?.type === 'Identifier' ? importedNameByLocalName.get(node.name) ?? null : null;
    }

    function reportMissingRepo(node: ClassDeclaration | ClassExpression): void {
      if (getImportedName(node.superClass) !== PLUGIN_BASE_NAME) {
        return;
      }
      const hasGitHubRepo = node.body.body.some((member) => member.type === 'MethodDefinition' && member.key.type === 'Identifier' && member.key.name === GET_GITHUB_REPO_METHOD_NAME);
      if (!hasGitHubRepo) {
        context.report({ messageId: MISSING_REPO_MESSAGE_ID, node: node.id ?? node });
      }
    }

    return {
      ClassDeclaration: reportMissingRepo,
      ClassExpression: reportMissingRepo,
      ImportDeclaration(node: ImportDeclaration): void {
        if (!String(node.source.value).startsWith(`${OBSIDIAN_LIB_PACKAGE_NAME}/`)) {
          return;
        }
        for (const specifier of node.specifiers) {
          if (specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier') {
            importedNameByLocalName.set(specifier.local.name, specifier.imported.name);
          }
        }
      },
      NewExpression(node: NewExpression): void {
        const name = getImportedName(node.callee);
        if (name !== null && COMMUNITY_COMMAND_HANDLER_NAMES.includes(name)) {
          context.report({ data: { name }, messageId: HAND_REGISTERED_MESSAGE_ID, node });
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Require a plugin to name its GitHub repository in `getGitHubRepo()`, so `PluginBase` registers the community commands'
    },
    messages: {
      [HAND_REGISTERED_MESSAGE_ID]: '`PluginBase` registers `{{name}}` itself. Remove this registration and override `getGitHubRepo()`; diagnostics for the bug form go in `getBugReportDiagnostics()`.',
      [MISSING_REPO_MESSAGE_ID]: 'Override `getGitHubRepo()` to return `owner/repo`, so `PluginBase` registers `Report a bug`, `Request a feature` and `Start a discussion`. Return `null` when the plugin has no GitHub repository.'
    },
    schema: [],
    type: 'problem'
  }
};
