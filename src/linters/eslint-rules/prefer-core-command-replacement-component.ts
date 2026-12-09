/**
 * @file
 *
 * ESLint rule: prefer-core-command-replacement-component
 *
 * Reports a hand-rolled takeover of built-in Obsidian commands and points it to `CoreCommandReplacementComponent` from
 * `@mnaoumov/obsidian-lib`. A plugin that replaces a core command by patching `app.commands.findCommand` or
 * `listCommands`, or by writing or deleting an entry of `app.commands.commands`, takes the user's hotkeys away from the
 * built-in command with no setting, no offer and no notice when another plugin replaces the same command, and leaves
 * the patch behind when it unloads unless it pairs itself with an uninstaller. The component does all of that behind the
 * plugin's `Replace the built-in <feature>` setting.
 *
 * The rule reads syntax only. It reports:
 *
 * - a call holding an object literal `{ $object: <x>.commands, methodName: 'findCommand' | 'listCommands' }`
 * (`registerMethodPatch`, `patchMethod`);
 * - a call whose first argument is `<x>.commands` and whose second is an object literal with a `findCommand` or
 * `listCommands` key (`registerPatch`, `around`), or a mutating `Object` / `Reflect` call (`Object.defineProperty`,
 * `Reflect.set`) whose second argument is that string;
 * - an assignment to `<x>.commands.findCommand` or `<x>.commands.listCommands`;
 * - a computed write or `delete` on `<x>.commands.commands[...]`, and a mutating `Object` / `Reflect` call whose first
 * argument is `<x>.commands.commands` (`Reflect.set`, `Reflect.deleteProperty`, `Object.defineProperty`,
 * `Object.assign`).
 *
 * Reads are not reported. There is no autofix, since the replacement has to be rewritten into the component's
 * parameters. The component's own implementation disables the rule on the line with its reason.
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
 * Message ID reported for a hand-rolled takeover of built-in commands.
 */
export const MESSAGE_ID = 'preferCoreCommandReplacementComponent';

const COMMANDS_PROPERTY_NAME = 'commands';
const OBJECT_PROPERTY_NAME = '$object';
const METHOD_NAME_PROPERTY_NAME = 'methodName';
const PATCHED_METHOD_NAMES: ReadonlySet<string> = new Set(['findCommand', 'listCommands']);
const MUTATING_CALLEE_NAMES: ReadonlySet<string> = new Set([
  'Object.assign',
  'Object.defineProperties',
  'Object.defineProperty',
  'Reflect.defineProperty',
  'Reflect.deleteProperty',
  'Reflect.set'
]);

/**
 * ESLint rule preferring `CoreCommandReplacementComponent` from `@mnaoumov/obsidian-lib` over a hand-rolled takeover of
 * built-in commands.
 */
export const preferCoreCommandReplacementComponent: Rule.RuleModule = {
  create(context) {
    type RuleContext = Readonly<TSESLint.RuleContext<typeof MESSAGE_ID, []>>;
    const tsContext = castTo<RuleContext>(context);

    function report(node: TSESTree.Node): void {
      tsContext.report({
        messageId: MESSAGE_ID,
        node
      });
    }

    return {
      AssignmentExpression(node: Rule.Node): void {
        const assignment = toTSESTreeNode(node) as TSESTree.AssignmentExpression;
        if (isPatchedTarget(assignment.left)) {
          report(assignment.left);
        }
      },
      CallExpression(node: Rule.Node): void {
        const callExpression = toTSESTreeNode(node) as TSESTree.CallExpression;
        const reportedNode = getCallTakeoverNode(callExpression);
        if (reportedNode) {
          report(reportedNode);
        }
      },
      UnaryExpression(node: Rule.Node): void {
        const unaryExpression = toTSESTreeNode(node) as TSESTree.UnaryExpression;
        if (unaryExpression.operator === 'delete' && isCommandRegistryEntry(unaryExpression.argument)) {
          report(unaryExpression.argument);
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Prefer `CoreCommandReplacementComponent` from `@mnaoumov/obsidian-lib` over patching `app.commands` to take over built-in commands'
    },
    messages: {
      [MESSAGE_ID]: 'Use `CoreCommandReplacementComponent` from `@mnaoumov/obsidian-lib/components/core-command-replacement-component` to take over built-in commands, instead of patching `app.commands`: it keeps the takeover behind the plugin\'s `Replace the built-in <feature>` setting (off by default), offers it to the user, reports a conflict with another plugin, and undoes itself on unload.'
    },
    schema: [],
    type: 'suggestion'
  }
};

function getCalleeName(callee: TSESTree.Expression): null | string {
  if (callee.type !== AST_NODE_TYPES.MemberExpression || callee.object.type !== AST_NODE_TYPES.Identifier) {
    return null;
  }

  const memberName = getMemberName(callee);
  return memberName === null ? null : `${callee.object.name}.${memberName}`;
}

function getCallTakeoverNode(callExpression: TSESTree.CallExpression): null | TSESTree.Node {
  for (const argument of callExpression.arguments) {
    if (argument.type === AST_NODE_TYPES.ObjectExpression && isMethodPatchOptions(argument)) {
      return argument;
    }
  }

  const [target, second] = callExpression.arguments;
  if (!target) {
    return null;
  }

  const isMutatingCall = MUTATING_CALLEE_NAMES.has(getCalleeName(callExpression.callee) ?? '');
  if (isMutatingCall && isCommandRegistry(target)) {
    return target;
  }

  if (!isCommandManager(target) || !second) {
    return null;
  }

  const methodName = getStaticString(second);
  if (methodName !== null) {
    return isMutatingCall && PATCHED_METHOD_NAMES.has(methodName) ? second : null;
  }

  if (second.type === AST_NODE_TYPES.ObjectExpression) {
    for (const property of second.properties) {
      if (property.type === AST_NODE_TYPES.Property && PATCHED_METHOD_NAMES.has(getPropertyKeyName(property) ?? '')) {
        return property.key;
      }
    }
  }

  return null;
}

function getMemberName(memberExpression: TSESTree.MemberExpression): null | string {
  if (!memberExpression.computed) {
    return memberExpression.property.type === AST_NODE_TYPES.Identifier ? memberExpression.property.name : null;
  }

  return getStaticString(memberExpression.property);
}

function getPropertyKeyName(property: TSESTree.Property): null | string {
  if (!property.computed) {
    if (property.key.type === AST_NODE_TYPES.Identifier) {
      return property.key.name;
    }

    return typeof property.key.value === 'string' ? property.key.value : null;
  }

  return getStaticString(property.key);
}

function getStaticString(node: TSESTree.Node): null | string {
  if (node.type === AST_NODE_TYPES.Literal && typeof node.value === 'string') {
    return node.value;
  }

  if (node.type === AST_NODE_TYPES.TemplateLiteral && node.expressions.length === 0) {
    return node.quasis.map((quasi) => quasi.value.cooked).join('');
  }

  return null;
}

/**
 * Checks whether a node is `<x>.commands`, the command manager.
 *
 * @param node - The node.
 * @returns Whether the node is the command manager.
 */
function isCommandManager(node: TSESTree.Node): boolean {
  return node.type === AST_NODE_TYPES.MemberExpression && getMemberName(node) === COMMANDS_PROPERTY_NAME;
}

/**
 * Checks whether a node is `<x>.commands.commands`, the command registry.
 *
 * @param node - The node.
 * @returns Whether the node is the command registry.
 */
function isCommandRegistry(node: TSESTree.Node): boolean {
  return node.type === AST_NODE_TYPES.MemberExpression && getMemberName(node) === COMMANDS_PROPERTY_NAME && isCommandManager(node.object);
}

/**
 * Checks whether a node is `<x>.commands.commands[...]`, an entry of the command registry.
 *
 * @param node - The node.
 * @returns Whether the node is a registry entry.
 */
function isCommandRegistryEntry(node: TSESTree.Node): boolean {
  return node.type === AST_NODE_TYPES.MemberExpression && node.computed && isCommandRegistry(node.object);
}

function isMethodPatchOptions(objectExpression: TSESTree.ObjectExpression): boolean {
  let hasCommandManager = false;
  let hasPatchedMethodName = false;
  for (const property of objectExpression.properties) {
    if (property.type !== AST_NODE_TYPES.Property) {
      continue;
    }

    const keyName = getPropertyKeyName(property);
    if (keyName === OBJECT_PROPERTY_NAME && isCommandManager(property.value)) {
      hasCommandManager = true;
    } else if (keyName === METHOD_NAME_PROPERTY_NAME && PATCHED_METHOD_NAMES.has(getStaticString(property.value) ?? '')) {
      hasPatchedMethodName = true;
    }
  }

  return hasCommandManager && hasPatchedMethodName;
}

function isPatchedTarget(node: TSESTree.Node): boolean {
  if (node.type !== AST_NODE_TYPES.MemberExpression) {
    return false;
  }

  if (isCommandRegistryEntry(node)) {
    return true;
  }

  return PATCHED_METHOD_NAMES.has(getMemberName(node) ?? '') && isCommandManager(node.object);
}
