/**
 * @file
 *
 * ESLint rule: deprecated-plugin-notice-only
 *
 * A plugin whose `manifest.json` `description` starts with `Deprecated: ` is deprecated in favour of a successor, and
 * its release keeps only the notice pointing at that successor: no command, view, event, ribbon icon, status bar
 * item, editor extension, post-processor, protocol handler or other feature. The rule reports, in such a plugin's
 * source:
 *
 * - a call of an Obsidian method that registers a feature (`FEATURE_METHOD_NAMES`: `addCommand`, `registerView`,
 *   `registerEvent`, `registerDomEvent`, `registerInterval`...), whatever its receiver, since a component's
 *   `registerEvent` registers a feature as much as the plugin's does;
 * - a `new` of an `@mnaoumov/obsidian-lib` class that registers one: a `*Registrar` or `*RegistrarComponent`, a
 *   `*CommandHandler`, and the components in `FEATURE_COMPONENT_NAMES`;
 * - a class extending an `@mnaoumov/obsidian-lib` `*CommandHandler`, which is a command.
 *
 * What the notice itself needs stays allowed: `addChild`, `PluginSuggestionComponent`, a layout-ready callback, a
 * settings tab holding only banners (`addSettingTab`, `PluginSettingsTabComponent`) and a data handler.
 *
 * The plugin root is the nearest folder above the linted file holding `manifest.json` and `src/main.ts`; its manifest
 * is read once per lint run. A file outside any plugin, or in a plugin that is not deprecated, is never reported.
 * Detection reads syntax only: a registration reached through a helper imported from elsewhere is out of sight.
 */

import type { Rule } from 'eslint';
import type {
  CallExpression,
  ClassDeclaration,
  ClassExpression,
  Expression,
  ImportDeclaration,
  NewExpression,
  Node,
  Super
} from 'estree';

import {
  existsSync,
  readFileSync
} from 'node:fs';
import {
  dirname,
  join,
  resolve
} from 'node:path';

import { isPluginRoot } from '../plugin-description.ts';

/**
 * Message ID reported for a feature registered by a deprecated plugin.
 */
export const MESSAGE_ID = 'deprecatedPluginNoticeOnly';

/**
 * The prefix of a deprecated plugin's `manifest.json` `description`.
 */
export const DEPRECATED_DESCRIPTION_PREFIX = 'Deprecated: ';

/**
 * Obsidian methods (of `Plugin` and `Component`) whose call registers a feature.
 */
export const FEATURE_METHOD_NAMES: readonly string[] = [
  'addCommand',
  'addRibbonIcon',
  'addStatusBarItem',
  'registerBasesView',
  'registerCliHandler',
  'registerDomEvent',
  'registerEditorExtension',
  'registerEditorSuggest',
  'registerEvent',
  'registerExtensions',
  'registerHoverLinkSource',
  'registerInterval',
  'registerMarkdownCodeBlockProcessor',
  'registerMarkdownPostProcessor',
  'registerObsidianProtocolHandler',
  'registerPropertyType',
  'registerView'
];

/**
 * `@mnaoumov/obsidian-lib` components that register a feature, beside the `*Registrar` and `*CommandHandler` classes
 * the rule recognizes by name.
 */
export const FEATURE_COMPONENT_NAMES: readonly string[] = [
  'AllWindowsStatusBarItemComponent',
  'CommandHandlerComponent',
  'ReconfigurableEditorExtensionComponent'
];

const OBSIDIAN_LIB_PACKAGE_NAME = '@mnaoumov/obsidian-lib';
const COMMAND_HANDLER_SUFFIX = 'CommandHandler';
const REGISTRAR_NAME_REGEXP = /Registrar(?:Component)?$/u;

const deprecationByPluginRoot = new Map<string, boolean>();
const pluginRootByFolder = new Map<string, null | string>();

/**
 * ESLint rule reporting a feature registered by a plugin whose manifest marks it deprecated.
 */
export const deprecatedPluginNoticeOnly: Rule.RuleModule = {
  create(context) {
    if (!isDeprecatedPluginFile(context.filename)) {
      return {};
    }

    const obsidianLibNames = new Set<string>();
    const obsidianLibNamespaces = new Set<string>();

    function getObsidianLibClassName(node: Expression | null | Super | undefined): null | string {
      if (node?.type === 'Identifier') {
        return obsidianLibNames.has(node.name) ? node.name : null;
      }
      if (
        node?.type === 'MemberExpression' && !node.computed && node.object.type === 'Identifier'
        && obsidianLibNamespaces.has(node.object.name) && node.property.type === 'Identifier'
      ) {
        return node.property.name;
      }
      return null;
    }

    function report(node: Node, name: string): void {
      context.report({
        data: { name },
        messageId: MESSAGE_ID,
        node
      });
    }

    function reportCommandHandlerSubclass(node: ClassDeclaration | ClassExpression): void {
      const superName = getObsidianLibClassName(node.superClass);
      if (superName?.endsWith(COMMAND_HANDLER_SUFFIX)) {
        report(node, superName);
      }
    }

    return {
      CallExpression(node: CallExpression): void {
        const methodName = getMemberName(node.callee);
        if (methodName !== null && FEATURE_METHOD_NAMES.includes(methodName)) {
          report(node, methodName);
        }
      },
      ClassDeclaration: reportCommandHandlerSubclass,
      ClassExpression: reportCommandHandlerSubclass,
      ImportDeclaration(node: ImportDeclaration): void {
        const source = node.source.value;
        if (typeof source !== 'string' || !isObsidianLibSpecifier(source)) {
          return;
        }
        for (const specifier of node.specifiers) {
          if (specifier.type === 'ImportNamespaceSpecifier') {
            obsidianLibNamespaces.add(specifier.local.name);
          } else {
            obsidianLibNames.add(specifier.local.name);
          }
        }
      },
      NewExpression(node: NewExpression): void {
        const className = getObsidianLibClassName(node.callee);
        if (className !== null && isFeatureClassName(className)) {
          report(node, className);
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Forbid registering any feature in a plugin whose `manifest.json` `description` starts with `Deprecated: `'
    },
    messages: {
      [MESSAGE_ID]: '`{{name}}` registers a feature, but `manifest.json` `description` starts with `Deprecated: `. A deprecated plugin keeps only the notice pointing at its successor: remove the feature.'
    },
    schema: [],
    type: 'problem'
  }
};

/**
 * Finds the plugin root of a file: the nearest folder above it holding `manifest.json` and `src/main.ts`.
 *
 * @param filename - The linted file.
 * @returns The plugin root, or `null` when the file is in no plugin.
 */
export function findPluginRoot(filename: string): null | string {
  const visited: string[] = [];
  let folder = dirname(resolve(filename));
  let pluginRoot: null | string | undefined;

  for (;;) {
    pluginRoot = pluginRootByFolder.get(folder);
    if (pluginRoot !== undefined) {
      break;
    }
    visited.push(folder);
    if (isPluginRoot(folder)) {
      pluginRoot = folder;
      break;
    }
    const parent = dirname(folder);
    if (parent === folder) {
      pluginRoot = null;
      break;
    }
    folder = parent;
  }

  for (const visitedFolder of visited) {
    pluginRootByFolder.set(visitedFolder, pluginRoot);
  }
  return pluginRoot;
}

/**
 * Tells whether a plugin's `manifest.json` `description` starts with {@link DEPRECATED_DESCRIPTION_PREFIX}.
 *
 * @param pluginRoot - The plugin root.
 * @returns `true` when the plugin is deprecated; `false` when it is not, or its manifest is missing or does not parse.
 */
export function isDeprecatedPlugin(pluginRoot: string): boolean {
  const cached = deprecationByPluginRoot.get(pluginRoot);
  if (cached !== undefined) {
    return cached;
  }
  const isDeprecated = readManifestDescription(pluginRoot)?.startsWith(DEPRECATED_DESCRIPTION_PREFIX) ?? false;
  deprecationByPluginRoot.set(pluginRoot, isDeprecated);
  return isDeprecated;
}

function getMemberName(node: Expression | Super): null | string {
  if (node.type !== 'MemberExpression') {
    return null;
  }
  if (!node.computed && node.property.type === 'Identifier') {
    return node.property.name;
  }
  if (node.property.type === 'Literal' && typeof node.property.value === 'string') {
    return node.property.value;
  }
  return null;
}

function isDeprecatedPluginFile(filename: string): boolean {
  const pluginRoot = findPluginRoot(filename);
  return pluginRoot !== null && isDeprecatedPlugin(pluginRoot);
}

function isFeatureClassName(className: string): boolean {
  return REGISTRAR_NAME_REGEXP.test(className)
    || className.endsWith(COMMAND_HANDLER_SUFFIX)
    || FEATURE_COMPONENT_NAMES.includes(className);
}

function isObsidianLibSpecifier(specifier: string): boolean {
  return specifier === OBSIDIAN_LIB_PACKAGE_NAME || specifier.startsWith(`${OBSIDIAN_LIB_PACKAGE_NAME}/`);
}

function readManifestDescription(pluginRoot: string): null | string {
  const manifestPath = join(pluginRoot, 'manifest.json');
  if (!existsSync(manifestPath)) {
    return null;
  }
  try {
    const manifest: unknown = JSON.parse(readFileSync(manifestPath, 'utf-8'));
    const description = (manifest as null | Partial<Record<string, unknown>>)?.['description'];
    return typeof description === 'string' ? description : null;
  } catch {
    return null;
  }
}
