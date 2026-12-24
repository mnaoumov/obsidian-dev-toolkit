/**
 * @file
 *
 * ESLint rule: community-commands-from-plugin-base
 *
 * `PluginBase` of `@mnaoumov/obsidian-lib` 15 registers `Report a bug`, `Request a feature` and `Start a discussion`
 * for a plugin that names its GitHub repository in `getGitHubRepo()`. A plugin that registers one by hand offers that
 * one alone, or registers its command id twice. In a file declaring a class that extends `PluginBase`, the rule reports:
 *
 * - the class, when it has no `getGitHubRepo()` method and the plugin has the bug-report issue form
 *   (`.github/ISSUE_TEMPLATE/bug_report.yml`). A plugin without the form may have no repository to name;
 * - a `new` of one of the three handlers, unless the class overrides the method that turns `PluginBase`'s own command
 *   off (`TURN_OFF_METHOD_NAME_BY_HANDLER_NAME`), as a plugin with a handler of its own does;
 * - a `new PluginSettingsTabComponent({...})` with no `commandHandlerComponent`, when the class names its repository:
 *   without it the settings tab offers no switch to hide the commands.
 *
 * A plugin with no GitHub repository says so by returning `null`.
 *
 * Never reported: a file outside any plugin; a plugin whose `manifest.json` marks it deprecated, which keeps only the
 * notice pointing at its successor; and a plugin whose installed `@mnaoumov/obsidian-lib` is older than
 * `MIN_OBSIDIAN_LIB_VERSION`, which has no `getGitHubRepo()` to override. Detection reads syntax only, by the imported
 * name.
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
  existsSync,
  readFileSync
} from 'node:fs';
import { join } from 'node:path';
import {
  lt,
  valid
} from 'semver';

import {
  OBSIDIAN_LIB_PACKAGE_NAME,
  readObsidianLibVersion
} from '../../obsidian-lib-floor.ts';
import {
  findPluginRoot,
  isDeprecatedPlugin
} from './deprecated-plugin-notice-only.ts';

/**
 * Message ID reported for a community command handler registered by hand.
 */
export const HAND_REGISTERED_MESSAGE_ID = 'handRegisteredCommunityCommand';

/**
 * Message ID reported for a settings tab that cannot offer the switches hiding the commands.
 */
export const MISSING_COMMAND_HANDLER_COMPONENT_MESSAGE_ID = 'missingCommandHandlerComponent';

/**
 * Message ID reported for a `PluginBase` subclass that does not name its GitHub repository.
 */
export const MISSING_REPO_MESSAGE_ID = 'missingGitHubRepo';

/**
 * The first `@mnaoumov/obsidian-lib` whose `PluginBase` registers the community commands.
 */
export const MIN_OBSIDIAN_LIB_VERSION = '15.0.0';

/**
 * The `@mnaoumov/obsidian-lib` command handlers `PluginBase` registers, with the method that turns each one off.
 */
export const TURN_OFF_METHOD_NAME_BY_HANDLER_NAME: ReadonlyMap<string, string> = new Map([
  ['OpenBugReportCommandHandler', 'hasBugReportForm'],
  ['OpenDiscussionCommandHandler', 'hasDiscussions'],
  ['OpenFeatureRequestCommandHandler', 'hasFeatureRequestForm']
]);

const BUG_REPORT_FORM_PATH = '.github/ISSUE_TEMPLATE/bug_report.yml';
const COMMAND_HANDLER_COMPONENT_PROPERTY_NAME = 'commandHandlerComponent';
const GET_GITHUB_REPO_METHOD_NAME = 'getGitHubRepo';
const PLUGIN_BASE_NAME = 'PluginBase';
const PLUGIN_SETTINGS_TAB_COMPONENT_NAME = 'PluginSettingsTabComponent';

type ClassNode = ClassDeclaration | ClassExpression;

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
    const namespaces = new Set<string>();
    const newExpressions: NewExpression[] = [];
    const pluginClasses: ClassNode[] = [];

    function getImportedName(node: Expression | null | Super | undefined): null | string {
      if (node?.type === 'Identifier') {
        return importedNameByLocalName.get(node.name) ?? null;
      }
      const isNamespaceMember = node?.type === 'MemberExpression' && !node.computed && node.object.type === 'Identifier' && namespaces.has(node.object.name);
      return isNamespaceMember && node.property.type === 'Identifier' ? node.property.name : null;
    }

    function collectPluginClass(node: ClassNode): void {
      if (getImportedName(node.superClass) === PLUGIN_BASE_NAME) {
        pluginClasses.push(node);
      }
    }

    function reportNewExpression(node: NewExpression, methodNames: ReadonlySet<string>): void {
      const name = getImportedName(node.callee);
      if (name === null) {
        return;
      }
      const turnOffMethodName = TURN_OFF_METHOD_NAME_BY_HANDLER_NAME.get(name);
      if (turnOffMethodName !== undefined && !methodNames.has(turnOffMethodName)) {
        context.report({ data: { name, turnOffMethodName }, messageId: HAND_REGISTERED_MESSAGE_ID, node });
      }
      if (name === PLUGIN_SETTINGS_TAB_COMPONENT_NAME && methodNames.has(GET_GITHUB_REPO_METHOD_NAME) && isMissingCommandHandlerComponent(node)) {
        context.report({ messageId: MISSING_COMMAND_HANDLER_COMPONENT_MESSAGE_ID, node });
      }
    }

    return {
      'ClassDeclaration': collectPluginClass,
      'ClassExpression': collectPluginClass,
      ImportDeclaration(node: ImportDeclaration): void {
        if (!String(node.source.value).startsWith(`${OBSIDIAN_LIB_PACKAGE_NAME}/`)) {
          return;
        }
        for (const specifier of node.specifiers) {
          if (specifier.type === 'ImportNamespaceSpecifier') {
            namespaces.add(specifier.local.name);
          } else if (specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier') {
            importedNameByLocalName.set(specifier.local.name, specifier.imported.name);
          }
        }
      },
      NewExpression(node: NewExpression): void {
        newExpressions.push(node);
      },
      'Program:exit': function reportFile(): void {
        // The files are read only for the one source file of a plugin that declares its class.
        if (pluginClasses.length === 0 || !hasCommunityCommands(pluginRoot)) {
          return;
        }
        const methodNames = new Set(pluginClasses.flatMap((pluginClass) => getMethodNames(pluginClass)));
        const hasBugReportForm = existsSync(join(pluginRoot, BUG_REPORT_FORM_PATH));
        if (!methodNames.has(GET_GITHUB_REPO_METHOD_NAME)) {
          if (!hasBugReportForm) {
            return;
          }
          for (const pluginClass of pluginClasses) {
            context.report({ messageId: MISSING_REPO_MESSAGE_ID, node: pluginClass.id ?? pluginClass });
          }
        }
        for (const newExpression of newExpressions) {
          reportNewExpression(newExpression, methodNames);
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Require a plugin to name its GitHub repository in `getGitHubRepo()`, so `PluginBase` registers the community commands'
    },
    messages: {
      [HAND_REGISTERED_MESSAGE_ID]: '`PluginBase` registers `{{name}}` itself. Remove this registration and override `getGitHubRepo()`; diagnostics for the bug form go in `getBugReportDiagnostics()`. To keep a handler of the plugin\'s own, return `false` from `{{turnOffMethodName}}()`.',
      [MISSING_COMMAND_HANDLER_COMPONENT_MESSAGE_ID]: 'Pass `commandHandlerComponent: this.commandHandlerComponent`, so the settings tab offers the switches that hide the plugin\'s commands.',
      [MISSING_REPO_MESSAGE_ID]: 'Override `getGitHubRepo()` to return `owner/repo`, so `PluginBase` registers `Report a bug`, `Request a feature` and `Start a discussion`. Return `null` when the plugin has no GitHub repository.'
    },
    schema: [],
    type: 'problem'
  }
};

function getMethodNames(node: ClassNode): string[] {
  return node.body.body.flatMap((member) => member.type === 'MethodDefinition' && !member.computed && member.key.type === 'Identifier' ? member.key.name : []);
}

function hasCommunityCommands(pluginRoot: string): boolean {
  const version = readObsidianLibVersion({
    packageJson: readJsonFile(join(pluginRoot, 'node_modules', OBSIDIAN_LIB_PACKAGE_NAME, 'package.json')),
    packageLockJson: readJsonFile(join(pluginRoot, 'package-lock.json'))
  });
  return version === null || valid(version) === null || !lt(version, MIN_OBSIDIAN_LIB_VERSION);
}

function isMissingCommandHandlerComponent(node: NewExpression): boolean {
  const params = node.arguments[0];
  return params?.type === 'ObjectExpression' && params.properties.every((property) => property.type !== 'SpreadElement' && (property.key.type !== 'Identifier' || property.key.name !== COMMAND_HANDLER_COMPONENT_PROPERTY_NAME));
}

function readJsonFile(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf-8'));
  } catch {
    return undefined;
  }
}
