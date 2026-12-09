/**
 * @file
 *
 * ESLint rule: prefer-view-of-type
 *
 * Reports the two hand-written ways of reaching "the view of type X" and points them to the helpers in
 * `@mnaoumov/obsidian-lib/view-of-type`:
 *
 * - **The first leaf's view**: `workspace.getLeavesOfType(viewType)[0]?.view` (also `.at(0)` and Obsidian's
 *   `.first()`). Since Obsidian `1.7.2` a leaf restored from the saved layout stays deferred until it is first shown,
 *   so that `view` can be a `DeferredView` placeholder, or an `UnknownView` stand-in when the view's plugin is
 *   disabled, and not the view at all. `getLoadedViewOfType(app, viewType)` returns only a loaded view,
 *   `loadViewOfType` loads a deferred leaf first, and `ensureLoadedViewOfType` also creates the leaf.
 * - **A hand-rolled deferred filter**: `workspace.getLeavesOfType(viewType).find((leaf) => !leaf.isDeferred)` (also
 *   `.filter`, and `leaf.isDeferred === false`). It misses the unknown-view stand-in, and the caller still casts the
 *   view; `getLoadedLeafOfType(app, viewType)` does both and types the view from the view type.
 *
 * The rule reads syntax only: a call of a method named `getLeavesOfType`, whatever its receiver. It has no autofix,
 * since the helpers take `app` rather than the workspace and return `null` where the hand-written code may have
 * returned a placeholder, so the caller has to be read. A genuine exception, such as the helpers' own implementation,
 * disables the rule on the line with its reason.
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
 * Message ID reported for the view of the first leaf of a type.
 */
export const FIRST_LEAF_VIEW_MESSAGE_ID = 'preferLoadedViewOfType';

/**
 * Message ID reported for a hand-rolled `!leaf.isDeferred` lookup.
 */
export const DEFERRED_FILTER_MESSAGE_ID = 'preferLoadedLeafOfType';

const GET_LEAVES_OF_TYPE_METHOD_NAME = 'getLeavesOfType';
const FIRST_ELEMENT_METHOD_NAMES = new Set(['at', 'first']);
const DEFERRED_FILTER_METHOD_NAMES = new Set(['filter', 'find']);
const DEFERRED_FLAG_PROPERTY_NAME = 'isDeferred';
const VIEW_PROPERTY_NAME = 'view';

/**
 * ESLint rule preferring the `@mnaoumov/obsidian-lib/view-of-type` helpers over reading the first leaf of a type or
 * filtering out deferred leaves by hand.
 */
export const preferViewOfType: Rule.RuleModule = {
  create(context) {
    type MessageId = typeof DEFERRED_FILTER_MESSAGE_ID | typeof FIRST_LEAF_VIEW_MESSAGE_ID;
    type RuleContext = Readonly<TSESLint.RuleContext<MessageId, []>>;
    const tsContext = castTo<RuleContext>(context);
    return {
      CallExpression(node: Rule.Node): void {
        const callExpression = toTSESTreeNode(node) as TSESTree.CallExpression;
        if (isDeferredFilterCall(callExpression)) {
          tsContext.report({
            messageId: DEFERRED_FILTER_MESSAGE_ID,
            node: callExpression
          });
        }
      },
      MemberExpression(node: Rule.Node): void {
        const memberExpression = toTSESTreeNode(node) as TSESTree.MemberExpression;
        if (getPropertyName(memberExpression) !== VIEW_PROPERTY_NAME) {
          return;
        }

        if (isFirstLeafOfType(memberExpression.object)) {
          tsContext.report({
            messageId: FIRST_LEAF_VIEW_MESSAGE_ID,
            node: memberExpression
          });
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Prefer the `@mnaoumov/obsidian-lib/view-of-type` helpers over `getLeavesOfType(...)[0].view` and a hand-rolled `!leaf.isDeferred` lookup'
    },
    messages: {
      [DEFERRED_FILTER_MESSAGE_ID]: 'Use `getLoadedLeafOfType(app, viewType)` from `@mnaoumov/obsidian-lib/view-of-type` instead of filtering out deferred leaves by hand: it also skips a leaf holding an unknown-view stand-in, and types the view from the view type. `loadLeafOfType` loads a deferred leaf instead of skipping it.',
      [FIRST_LEAF_VIEW_MESSAGE_ID]: 'The first leaf of a type may be deferred, so its `view` can be a placeholder rather than the view. Use `getLoadedViewOfType(app, viewType)` from `@mnaoumov/obsidian-lib/view-of-type`, `loadViewOfType` to load a deferred leaf, or `ensureLoadedViewOfType` to also create the leaf.'
    },
    schema: [],
    type: 'suggestion'
  }
};

function getMethodName(callExpression: TSESTree.CallExpression): null | string {
  return callExpression.callee.type === AST_NODE_TYPES.MemberExpression ? getPropertyName(callExpression.callee) : null;
}

function getPropertyName(memberExpression: TSESTree.MemberExpression): null | string {
  if (!memberExpression.computed) {
    return memberExpression.property.type === AST_NODE_TYPES.Identifier ? memberExpression.property.name : null;
  }

  return memberExpression.property.type === AST_NODE_TYPES.Literal && typeof memberExpression.property.value === 'string'
    ? memberExpression.property.value
    : null;
}

function getReceiver(callExpression: TSESTree.CallExpression): TSESTree.Expression {
  // The callers read the method name first, so the callee is a member expression here.
  return (callExpression.callee as TSESTree.MemberExpression).object;
}

function isDeferredFilterCall(callExpression: TSESTree.CallExpression): boolean {
  const methodName = getMethodName(callExpression);
  if (methodName === null || !DEFERRED_FILTER_METHOD_NAMES.has(methodName) || !isGetLeavesOfTypeCall(getReceiver(callExpression))) {
    return false;
  }

  const [callback] = callExpression.arguments;
  if (callback?.type !== AST_NODE_TYPES.ArrowFunctionExpression && callback?.type !== AST_NODE_TYPES.FunctionExpression) {
    return false;
  }

  if (callback.body.type !== AST_NODE_TYPES.BlockStatement) {
    return isNotDeferredTest(callback.body);
  }

  return callback.body.body.some((statement) => statement.type === AST_NODE_TYPES.ReturnStatement && !!statement.argument && isNotDeferredTest(statement.argument));
}

function isFirstLeafOfType(expression: TSESTree.Expression): boolean {
  if (expression.type === AST_NODE_TYPES.MemberExpression) {
    return expression.computed && expression.property.type === AST_NODE_TYPES.Literal && expression.property.value === 0
      && isGetLeavesOfTypeCall(expression.object);
  }

  if (expression.type !== AST_NODE_TYPES.CallExpression) {
    return false;
  }

  const methodName = getMethodName(expression);
  if (methodName === null || !FIRST_ELEMENT_METHOD_NAMES.has(methodName)) {
    return false;
  }

  const [index] = expression.arguments;
  const isFirstIndex = methodName !== 'at' || (index?.type === AST_NODE_TYPES.Literal && index.value === 0);
  return isFirstIndex && isGetLeavesOfTypeCall(getReceiver(expression));
}

function isGetLeavesOfTypeCall(expression: TSESTree.Expression): boolean {
  return expression.type === AST_NODE_TYPES.CallExpression && getMethodName(expression) === GET_LEAVES_OF_TYPE_METHOD_NAME;
}

function isIsDeferredRead(expression: TSESTree.Node): boolean {
  const unwrapped = expression.type === AST_NODE_TYPES.ChainExpression ? expression.expression : expression;
  return unwrapped.type === AST_NODE_TYPES.MemberExpression && getPropertyName(unwrapped) === DEFERRED_FLAG_PROPERTY_NAME;
}

function isLiteralFalse(expression: TSESTree.Node): boolean {
  return expression.type === AST_NODE_TYPES.Literal && expression.value === false;
}

function isNotDeferredTest(expression: TSESTree.Expression): boolean {
  switch (expression.type) {
    case AST_NODE_TYPES.BinaryExpression: {
      return (expression.operator === '===' || expression.operator === '==')
        && ((isIsDeferredRead(expression.left) && isLiteralFalse(expression.right))
          || (isIsDeferredRead(expression.right) && isLiteralFalse(expression.left)));
    }
    case AST_NODE_TYPES.LogicalExpression: {
      return expression.operator === '&&' && (isNotDeferredTest(expression.left) || isNotDeferredTest(expression.right));
    }
    case AST_NODE_TYPES.UnaryExpression: {
      return expression.operator === '!' && isIsDeferredRead(expression.argument);
    }
    default: {
      return false;
    }
  }
}
