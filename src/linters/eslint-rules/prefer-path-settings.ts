/**
 * @file
 *
 * ESLint rule: prefer-path-settings
 *
 * Reports a path-list setting matched by hand and points it to `PathSettings` from
 * `@mnaoumov/obsidian-lib/path-settings`. A list of vault paths a user types (excluded folders, ignored paths, glob
 * patterns) was matched in each plugin its own way: a substring test, a `startsWith` prefix test, an `isInFolder`
 * helper, a `RegExp` built from each entry. Each one took a different syntax, differed in letter case and in how it
 * treated a trailing slash, and none took globs. `PathSettings` takes plain paths, globs and regular expression
 * literals in one syntax, and `pathsValidator` validates the list in the settings tab.
 *
 * The rule reads syntax only. A list counts when it is a non-computed property whose name ends in `Paths`, `Folders`,
 * `Globs` or `PathPatterns`, or is one of `paths`, `folders`, `globs`, `pathPatterns`, read off an object whose access
 * chain names `settings` or `options` (`settings.excludedPaths`, `this.options.excludedPathPatterns`,
 * `this.pluginSettingsComponent.settings.headingAnchorFolders`), and is not in `allowedNames`; a list of paths
 * computed at runtime is not a setting. It is reported when it is iterated (`some`, `every`, `find`, `findIndex`,
 * `findLast`, `findLastIndex`, `filter`, `map`, `flatMap`, `forEach` with an inline callback, or `for...of`) and the
 * callback or loop body does one of:
 *
 * - calls `startsWith`, `endsWith` or `includes` on a path-like value (`path`, a lower-case name ending in `Path`, or
 *   a property such as `file.path`) that is not the entry itself;
 * - compares such a value with `===`, `!==`, `==` or `!=` against anything but a literal (not in `filter` or `map`,
 *   where that is how a settings tab removes or replaces an entry);
 * - builds a `RegExp` from the entry;
 * - passes such a value and the entry to one call (`isInFolder(path, folder)`, `minimatch(path, glob)`).
 *
 * A list handed to a helper as a plain parameter (`isInExcludedFolder(path, settings.excludedFolders)`, iterating
 * `folders` inside) is out of sight, so the rule under-reports rather than guesses.
 *
 * Left alone on purpose: a list whose syntax is its product (`ignorePatterns` in gitignore syntax), URL lists, base
 * name lists (`*FileNames`), an exact-record lookup `list.includes(path)`, and a longest-prefix strip that is not a
 * filter. A name the suffixes catch that is genuinely not a vault-path filter goes in `allowedNames`, or the line
 * disables the rule with its reason. No autofix: the setting's saved entries need a one-time conversion to the
 * `PathSettings` syntax.
 */
import type { TSESTree } from '@typescript-eslint/utils';
import type { Rule } from 'eslint';

import { toTSESTreeNode } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/ts-estree-node';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import {
  AST_NODE_TYPES,
  TSESLint
} from '@typescript-eslint/utils';

/**
 * Message ID reported for a path-list setting matched by hand.
 */
export const MESSAGE_ID = 'preferPathSettings';

/**
 * Options of the `prefer-path-settings` rule.
 */
export interface PreferPathSettingsOptions {
  /**
   * List names the rule leaves alone, for a list the suffixes catch that is not a vault-path filter.
   */
  readonly allowedNames?: readonly string[];
}

const LIST_NAME_REGEXP = /^(?:paths|folders|globs|pathPatterns)$|[\da-z](?:Paths|Folders|Globs|PathPatterns)$/u;
const PATH_LIKE_NAME_REGEXP = /^(?:path|[a-z][\dA-Za-z]*Path)$/u;
const SETTINGS_OBJECT_NAME_REGEXP = /settings|options/iu;
const STRING_TEST_METHOD_NAMES = new Set(['endsWith', 'includes', 'startsWith']);
const EQUALITY_OPERATORS = new Set(['!=', '!==', '==', '===']);
const ITERATION_METHOD_NAMES = new Set(['every', 'filter', 'find', 'findIndex', 'findLast', 'findLastIndex', 'flatMap', 'forEach', 'map', 'some']);
const EDITING_METHOD_NAMES = new Set(['filter', 'map']);
const REGEXP_NAME = 'RegExp';
const PARENT_KEY = 'parent';

interface MaybeNode {
  readonly type?: unknown;
}

interface ScanParams {
  readonly body: TSESTree.Node;
  readonly entryName: null | string;
  readonly shouldCheckEquality: boolean;
}

/**
 * ESLint rule preferring `PathSettings` from `@mnaoumov/obsidian-lib` over a path-list setting matched by hand.
 */
export const preferPathSettings: Rule.RuleModule = {
  create(context) {
    type RuleOptions = [PreferPathSettingsOptions?];
    type RuleContext = Readonly<TSESLint.RuleContext<typeof MESSAGE_ID, RuleOptions>>;
    const tsContext = castTo<RuleContext>(context);
    const [options] = tsContext.options;
    const allowedNames = new Set(options?.allowedNames);

    function reportIfMatched(listNode: TSESTree.Node, params: ScanParams): void {
      const name = getListName(listNode);
      if (name === null || allowedNames.has(name)) {
        return;
      }

      if (hasHandMatch(params)) {
        tsContext.report({
          data: { name },
          messageId: MESSAGE_ID,
          node: listNode
        });
      }
    }

    return {
      CallExpression(node: Rule.Node): void {
        const callExpression = toTSESTreeNode(node) as TSESTree.CallExpression;
        const callee = callExpression.callee;
        if (callee.type !== AST_NODE_TYPES.MemberExpression || callee.computed || callee.property.type !== AST_NODE_TYPES.Identifier) {
          return;
        }

        const methodName = callee.property.name;
        if (!ITERATION_METHOD_NAMES.has(methodName)) {
          return;
        }

        const [callback] = callExpression.arguments;
        if (callback?.type !== AST_NODE_TYPES.ArrowFunctionExpression && callback?.type !== AST_NODE_TYPES.FunctionExpression) {
          return;
        }

        const [entry] = callback.params;
        reportIfMatched(callee.object, {
          body: callback.body,
          entryName: entry?.type === AST_NODE_TYPES.Identifier ? entry.name : null,
          shouldCheckEquality: !EDITING_METHOD_NAMES.has(methodName)
        });
      },
      ForOfStatement(node: Rule.Node): void {
        const forOfStatement = toTSESTreeNode(node) as TSESTree.ForOfStatement;
        reportIfMatched(forOfStatement.right, {
          body: forOfStatement.body,
          entryName: getForOfEntryName(forOfStatement.left),
          shouldCheckEquality: true
        });
      }
    };
  },
  meta: {
    docs: {
      description: 'Prefer `PathSettings` from `@mnaoumov/obsidian-lib` over a path-list setting matched by hand'
    },
    messages: {
      [MESSAGE_ID]: '`{{name}}` is matched by hand. Match it through `PathSettings` from `@mnaoumov/obsidian-lib/path-settings`, which takes plain paths, globs and regular expressions, and validate it with `pathsValidator`; convert the saved entries once. A list that is not a vault-path filter goes in the rule\'s `allowedNames`.'
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          allowedNames: {
            items: { type: 'string' },
            type: 'array'
          }
        },
        type: 'object'
      }
    ],
    type: 'suggestion'
  }
};

function containsIdentifier(node: TSESTree.Node, name: string): boolean {
  return hasNode(node, (child) => child.type === AST_NODE_TYPES.Identifier && child.name === name);
}

function getForOfEntryName(left: TSESTree.ForOfStatement['left']): null | string {
  if (left.type === AST_NODE_TYPES.Identifier) {
    return left.name;
  }

  if (left.type === AST_NODE_TYPES.VariableDeclaration) {
    const [declarator] = left.declarations;
    return declarator.id.type === AST_NODE_TYPES.Identifier ? declarator.id.name : null;
  }

  return null;
}

function getListName(node: TSESTree.Node): null | string {
  if (node.type !== AST_NODE_TYPES.MemberExpression || node.computed || node.property.type !== AST_NODE_TYPES.Identifier) {
    return null;
  }

  const name = node.property.name;
  return LIST_NAME_REGEXP.test(name) && isReadOffSettings(node.object) ? name : null;
}

function hasHandMatch(params: ScanParams): boolean {
  const { body, entryName, shouldCheckEquality } = params;
  return hasNode(body, (node) => {
    switch (node.type) {
      case AST_NODE_TYPES.BinaryExpression: {
        return shouldCheckEquality && EQUALITY_OPERATORS.has(node.operator) && isPathComparison(node, entryName);
      }
      case AST_NODE_TYPES.CallExpression: {
        return isStringTest(node, entryName) || isRegExpFromEntry(node, entryName) || isPathAndEntryCall(node, entryName);
      }
      case AST_NODE_TYPES.NewExpression: {
        return isRegExpFromEntry(node, entryName);
      }
      default: {
        return false;
      }
    }
  });
}

function hasNode(node: TSESTree.Node, isMatch: (node: TSESTree.Node) => boolean): boolean {
  if (isMatch(node)) {
    return true;
  }

  for (const [key, value] of Object.entries(node)) {
    if (key === PARENT_KEY) {
      continue;
    }

    const children = Array.isArray(value) ? value : [value];
    for (const child of children) {
      if (isNode(child) && hasNode(child, isMatch)) {
        return true;
      }
    }
  }

  return false;
}

function isLiteral(node: TSESTree.Node): boolean {
  return node.type === AST_NODE_TYPES.Literal || (node.type === AST_NODE_TYPES.TemplateLiteral && node.expressions.length === 0);
}

function isNode(value: unknown): value is TSESTree.Node {
  return typeof value === 'object' && value !== null && typeof (value as MaybeNode).type === 'string';
}

function isOtherPath(node: TSESTree.Node, entryName: null | string): boolean {
  return isPathLike(node) && (entryName === null || !containsIdentifier(node, entryName));
}

function isPathAndEntryCall(node: TSESTree.CallExpression, entryName: null | string): boolean {
  if (entryName === null) {
    return false;
  }

  const arguments_ = node.arguments;
  return arguments_.some((argument) => isOtherPath(argument, entryName)) && arguments_.some((argument) => containsIdentifier(argument, entryName));
}

function isPathComparison(node: TSESTree.BinaryExpression, entryName: null | string): boolean {
  const { left, right } = node;
  return (isOtherPath(left, entryName) && !isLiteral(right)) || (isOtherPath(right, entryName) && !isLiteral(left));
}

function isPathLike(node: TSESTree.Node): boolean {
  return node.type === AST_NODE_TYPES.Identifier ? PATH_LIKE_NAME_REGEXP.test(node.name) : node.type === AST_NODE_TYPES.MemberExpression && !node.computed && node.property.type === AST_NODE_TYPES.Identifier
    && PATH_LIKE_NAME_REGEXP.test(node.property.name);
}

function isReadOffSettings(node: TSESTree.Expression): boolean {
  if (node.type === AST_NODE_TYPES.Identifier) {
    return SETTINGS_OBJECT_NAME_REGEXP.test(node.name);
  }

  if (node.type !== AST_NODE_TYPES.MemberExpression) {
    return false;
  }

  return (!node.computed && node.property.type === AST_NODE_TYPES.Identifier && SETTINGS_OBJECT_NAME_REGEXP.test(node.property.name))
    || isReadOffSettings(node.object);
}

function isRegExpFromEntry(
  node: TSESTree.CallExpression | TSESTree.NewExpression,
  entryName: null | string
): boolean {
  const [source] = node.arguments;
  return entryName !== null && node.callee.type === AST_NODE_TYPES.Identifier && node.callee.name === REGEXP_NAME && source !== undefined
    && containsIdentifier(source, entryName);
}

function isStringTest(node: TSESTree.CallExpression, entryName: null | string): boolean {
  const callee = node.callee;
  return callee.type === AST_NODE_TYPES.MemberExpression && !callee.computed && callee.property.type === AST_NODE_TYPES.Identifier
    && STRING_TEST_METHOD_NAMES.has(callee.property.name) && isOtherPath(callee.object, entryName);
}
