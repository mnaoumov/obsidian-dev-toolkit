/**
 * @file
 *
 * ESLint rule: note-settings-under-plugin-key
 *
 * A plugin that lets a note override its settings reads them from ONE top-level property, named after the plugin in
 * camelCase and holding a mapping (`readableValues: { numberLocale: de }`), never from a flat key of its own
 * (`numberLocale: de`) or another spelling of the plugin's name. `getNoteSettings` from
 * `@mnaoumov/obsidian-lib/note-settings` reads that mapping and builds the key.
 *
 * The rule reports a top-level key read from a note's front matter when the key is known statically and is none of:
 *
 * - the plugin's own key, which `getNoteSettingsKey` makes from the `manifest.json` `name`;
 * - a key in `STANDARD_KEYS`: Obsidian's own, `title`, and the markers of two widespread plugins' files;
 * - a key in the `allowedKeys` option, where a plugin lists the note's DATA it works with, such as a book's `author`.
 *
 * A front matter is recognized by name, an expression ending in `frontmatter` (`cache.frontmatter`,
 * `originalFrontmatter`), and a read is a member access, a destructuring or Obsidian's `parseFrontMatterEntry` /
 * `parseFrontMatterStringArray`. A write (an assignment or a `delete`) is not a read. With type information a key held
 * in a constant counts too, imported ones included, and an object that has no string index signature, so is no note's
 * front matter, is left alone. A key the user picks in the settings is a plain `string` and is never reported.
 *
 * The plugin root is the nearest folder above the linted file holding `manifest.json` and `src/main.ts`. The rule does
 * nothing outside a plugin, or in one whose `@mnaoumov/obsidian-lib` predates the helper its message points to.
 */

import type {
  ParserServices,
  TSESTree
} from '@typescript-eslint/utils';
import type { Rule } from 'eslint';

import { toTSESTreeNode } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/ts-estree-node';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import {
  AST_NODE_TYPES,
  TSESLint
} from '@typescript-eslint/utils';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { findPluginRoot } from './deprecated-plugin-notice-only.ts';

/**
 * Message ID reported for a top-level key that is not the plugin's own.
 */
export const MESSAGE_ID = 'noteSettingsUnderPluginKey';

/**
 * Options of the `note-settings-under-plugin-key` rule.
 */
export interface NoteSettingsUnderPluginKeyOptions {
  /**
   * Top-level keys the plugin may read, because they hold the note's data rather than a setting of the plugin.
   */
  readonly allowedKeys?: readonly string[];
}

interface NoteSettingsKeyModule {
  readonly getNoteSettingsKey: (this: void, pluginName: string) => string;
}

const STANDARD_KEYS: readonly string[] = [
  'alias',
  'aliases',
  'cover',
  'cssclass',
  'cssclasses',
  'description',
  'excalidraw-plugin',
  'image',
  'kanban-plugin',
  'permalink',
  'position',
  'publish',
  'tag',
  'tags',
  'title'
];

const FRONTMATTER_NAME_REGEXP = /front_?matter$/iu;
const PARSE_FUNCTION_NAMES = new Set(['parseFrontMatterEntry', 'parseFrontMatterStringArray']);
const NOTE_SETTINGS_KEY_MODULE = '@mnaoumov/obsidian-lib/note-settings-key';
const MISSING_MODULE_ERROR_CODES = new Set(['ERR_PACKAGE_PATH_NOT_EXPORTED', 'MODULE_NOT_FOUND']);

const pluginKeyByPluginRoot = new Map<string, null | string>();

/**
 * ESLint rule requiring a plugin to read its per-note settings from its one camelCase-name property.
 */
export const noteSettingsUnderPluginKey: Rule.RuleModule = {
  create(context) {
    const pluginRoot = findPluginRoot(context.filename);
    const pluginKey = pluginRoot === null ? null : getPluginKey(pluginRoot);
    if (pluginKey === null) {
      return {};
    }

    type RuleOptions = [NoteSettingsUnderPluginKeyOptions?];
    type RuleContext = Readonly<TSESLint.RuleContext<typeof MESSAGE_ID, RuleOptions>>;
    const tsContext = castTo<RuleContext>(context);
    const [options] = tsContext.options;
    const allowedKeys = new Set([...STANDARD_KEYS, ...(options?.allowedKeys ?? []), pluginKey]);
    const services = context.sourceCode.parserServices as Partial<ParserServices>;
    const checker = services.program?.getTypeChecker();

    function getType(node: TSESTree.Node): null | ReturnType<NonNullable<typeof checker>['getTypeAtLocation']> {
      const tsNode = services.esTreeNodeToTSNodeMap?.get(node);
      return checker && tsNode ? checker.getNonNullableType(checker.getTypeAtLocation(tsNode)) : null;
    }

    function getStaticKey(node: TSESTree.Node): null | string {
      const type = getType(node);
      return type?.isStringLiteral() ? type.value : getLiteralKey(node);
    }

    function isNoteFrontmatter(node: TSESTree.Node): boolean {
      const source = unwrap(node);
      const name = getName(source);
      if (name === null || !FRONTMATTER_NAME_REGEXP.test(name)) {
        return false;
      }
      const type = getType(source);
      return type === null || checker?.typeToString(type) === 'any' || type.getStringIndexType() !== undefined;
    }

    function reportKey(key: null | string, node: TSESTree.Node): void {
      if (key === null || allowedKeys.has(key)) {
        return;
      }
      tsContext.report({
        data: { key, pluginKey: castTo<string>(pluginKey) },
        messageId: MESSAGE_ID,
        node
      });
    }

    function reportPattern(pattern: TSESTree.Node, source: null | TSESTree.Node): void {
      if (pattern.type !== AST_NODE_TYPES.ObjectPattern || source === null || !isNoteFrontmatter(source)) {
        return;
      }
      for (const property of pattern.properties) {
        if (property.type === AST_NODE_TYPES.Property) {
          reportKey(getPropertyKey(property.key, property.computed, getStaticKey), property);
        }
      }
    }

    return {
      CallExpression(node: Rule.Node): void {
        const { arguments: $arguments, callee } = toTSESTreeNode(node) as TSESTree.CallExpression;
        const [, key] = $arguments;
        if (callee.type === AST_NODE_TYPES.Identifier && PARSE_FUNCTION_NAMES.has(callee.name) && key) {
          reportKey(getStaticKey(key), key);
        }
      },
      MemberExpression(node: Rule.Node): void {
        const memberExpression = toTSESTreeNode(node) as TSESTree.MemberExpression;
        if (!isWrite(memberExpression) && isNoteFrontmatter(memberExpression.object)) {
          reportKey(getPropertyKey(memberExpression.property, memberExpression.computed, getStaticKey), memberExpression);
        }
      },
      VariableDeclarator(node: Rule.Node): void {
        const { id, init } = toTSESTreeNode(node) as TSESTree.VariableDeclarator;
        reportPattern(id, init);
      }
    };
  },
  meta: {
    docs: {
      description: 'Require a plugin to read its per-note settings from one top-level property, the plugin\'s name in camelCase'
    },
    messages: {
      [MESSAGE_ID]: 'The top-level note property `{{key}}` is not this plugin\'s own. Put a per-note setting under `{{pluginKey}}`, named like its `PluginSettings` field, and read it with `getNoteSettings` from `@mnaoumov/obsidian-lib/note-settings`. If `{{key}}` holds the note\'s data, not a setting, list it in this rule\'s `allowedKeys` option.'
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          allowedKeys: {
            items: { type: 'string' },
            type: 'array'
          }
        },
        type: 'object'
      }
    ],
    type: 'problem'
  }
};

/**
 * Gets the property a plugin's per-note settings live under.
 *
 * @param pluginRoot - The plugin root.
 * @returns The key, or `null` when the manifest names no plugin or the installed `@mnaoumov/obsidian-lib` has no `note-settings-key` module.
 */
export function getPluginKey(pluginRoot: string): null | string {
  let pluginKey = pluginKeyByPluginRoot.get(pluginRoot);
  if (pluginKey === undefined) {
    const pluginName = readPluginName(pluginRoot);
    pluginKey = pluginName === null ? null : loadNoteSettingsKeyModule(pluginRoot)?.getNoteSettingsKey(pluginName) ?? null;
    pluginKeyByPluginRoot.set(pluginRoot, pluginKey);
  }
  return pluginKey;
}

/**
 * Reads the name of a plugin from its `manifest.json`.
 *
 * @param pluginRoot - The plugin root.
 * @returns The name, or `null` when the manifest is missing, does not parse or names no plugin.
 */
export function readPluginName(pluginRoot: string): null | string {
  try {
    const manifest = JSON.parse(readFileSync(join(pluginRoot, 'manifest.json'), 'utf-8')) as null | Partial<Record<string, unknown>>;
    const name = manifest?.['name'];
    return typeof name === 'string' ? name : null;
  } catch {
    return null;
  }
}

function getLiteralKey(node: TSESTree.Node): null | string {
  return node.type === AST_NODE_TYPES.Literal && typeof node.value === 'string' ? node.value : null;
}

function getName(node: TSESTree.Node): null | string {
  if (node.type === AST_NODE_TYPES.Identifier) {
    return node.name;
  }
  return node.type === AST_NODE_TYPES.MemberExpression ? getPropertyKey(node.property, node.computed, getLiteralKey) : null;
}

function getPropertyKey(key: TSESTree.Node, isComputed: boolean, getComputedKey: (node: TSESTree.Node) => null | string): null | string {
  return !isComputed && key.type === AST_NODE_TYPES.Identifier ? key.name : getComputedKey(key);
}

function isWrite(node: TSESTree.MemberExpression): boolean {
  const { parent } = node;
  return parent.type === AST_NODE_TYPES.AssignmentExpression
    ? parent.left === node
    : parent.type === AST_NODE_TYPES.UnaryExpression && parent.operator === 'delete';
}

/*
 * The module is loaded from the plugin's own `@mnaoumov/obsidian-lib` when the rule runs, never by a static import: the
 * peer range admits versions without it, and a static import would then fail the whole shared config at load.
 */
function loadNoteSettingsKeyModule(pluginRoot: string): NoteSettingsKeyModule | null {
  try {
    return createRequire(join(pluginRoot, 'package.json'))(NOTE_SETTINGS_KEY_MODULE) as NoteSettingsKeyModule;
  } catch (error) {
    if (MISSING_MODULE_ERROR_CODES.has(String((error as NodeJS.ErrnoException).code))) {
      return null;
    }
    throw error;
  }
}

function unwrap(node: TSESTree.Node): TSESTree.Node {
  let unwrapped = node;
  for (;;) {
    switch (unwrapped.type) {
      case AST_NODE_TYPES.ChainExpression:
      case AST_NODE_TYPES.TSAsExpression:
      case AST_NODE_TYPES.TSNonNullExpression:
      case AST_NODE_TYPES.TSTypeAssertion: {
        unwrapped = unwrapped.expression;
        break;
      }
      case AST_NODE_TYPES.LogicalExpression: {
        unwrapped = unwrapped.left;
        break;
      }
      default: {
        return unwrapped;
      }
    }
  }
}
