/**
 * @file
 *
 * ESLint rule: no-hand-made-notice-button
 *
 * Reports a button built by hand in the content of a notice. Obsidian gives a `<button>` in a notice no spacing, so two
 * of them touch each other, and a label longer than the notice is cut off at its edge. `@mnaoumov/obsidian-lib` renders
 * a notice's buttons in one spaced row that wraps: pass them through the `buttons` option of
 * `PluginNoticeComponent.showNotice()`, or build a row with `createNoticeButtons()` from its `notice-buttons.ts` when
 * the notice needs several rows or changes its buttons while it is shown.
 *
 * The content of a notice is the first argument of `showNotice(...)`, `showAutoHideNotice(...)` and `new Notice(...)`,
 * and the `content` of `showNoticeAfterDelay({ ... })`. A hand-made button is a `createEl('button', ...)`, a
 * `document.createElement('button')` or a `new ButtonComponent(...)` anywhere in it. The rule follows the content
 * through the file: a variable's initializer, what is later called on a variable holding an element or a fragment
 * (`fragment.append(button)`) or done with it (`addButton(fragment)`), a function of the file, and a method of the class
 * (`this.renderContent(fragment)`). It does not look into the handlers of a click, which may open a modal with buttons
 * of its own.
 *
 * Detection reads one file and only syntax: a button built by a helper imported from elsewhere is out of sight. Tests
 * are not linted by it: a fixture may build any button.
 */

import type { TSESTree } from '@typescript-eslint/utils';
import type { Rule } from 'eslint';
import type {
  CallExpression,
  Expression,
  Identifier,
  NewExpression,
  Node,
  SpreadElement
} from 'estree';

import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { AST_NODE_TYPES } from '@typescript-eslint/utils';

/**
 * Message ID reported for a button built by hand in a notice.
 */
export const MESSAGE_ID = 'noHandMadeNoticeButton';

const BUTTON_TAG = 'button';
const BUTTON_COMPONENT_CLASS_NAME = 'ButtonComponent';
const NOTICE_CLASS_NAME = 'Notice';
const DELAYED_NOTICE_FUNCTION_NAME = 'showNoticeAfterDelay';
const CREATE_ELEMENT_FUNCTION_NAMES = new Set(['createEl', 'createElement']);
const NOTICE_FUNCTION_NAMES = new Set(['showAutoHideNotice', 'showNotice']);

/**
 * Functions and methods that return an element or a fragment, so what is done with their result builds the content.
 */
const CONTENT_FACTORY_NAMES = new Set(['createDiv', 'createDocumentFragment', 'createEl', 'createElement', 'createFragment', 'createSpan']);

/**
 * Methods whose arguments run on a user's action rather than build the content.
 */
const HANDLER_METHOD_NAMES = new Set(['addEventListener', 'onClick']);

/**
 * ESLint rule reporting a button built by hand in the content of a notice.
 */
export const noHandMadeNoticeButton: Rule.RuleModule = {
  create(context) {
    const { sourceCode } = context;
    const reportedNodes = new Set<Node>();

    function reportButtons(content: Node | undefined): void {
      const visitedNodes = new Set<Node>();
      const pendingNodes: Node[] = content ? [content] : [];

      for (let node = pendingNodes.pop(); node; node = pendingNodes.pop()) {
        if (visitedNodes.has(node)) {
          continue;
        }
        visitedNodes.add(node);

        if (isHandMadeButton(node) && !reportedNodes.has(node)) {
          reportedNodes.add(node);
          context.report({ messageId: MESSAGE_ID, node });
        }

        pendingNodes.push(...getRelatedNodes(node), ...getChildNodes(node));
      }
    }

    function getChildNodes(node: Node): Node[] {
      if (node.type === 'CallExpression' && HANDLER_METHOD_NAMES.has(getCalleeName(node) ?? '')) {
        return [node.callee];
      }

      const children = castTo<Record<string, (Node | null)[] | Node | null | undefined>>(node);
      return ensureNonNullable(sourceCode.visitorKeys[node.type]).flatMap((key) => children[key]).filter((child) => !!child);
    }

    function getRelatedNodes(node: Node): Node[] {
      if (node.type === 'Identifier') {
        return getVariableNodes(node);
      }

      return node.type === 'MemberExpression' && node.object.type === 'ThisExpression' && node.property.type === 'Identifier'
        ? getMethodNodes(node, node.property.name)
        : [];
    }

    function getMethodNodes(node: Node, name: string): Node[] {
      let ancestor: null | Rule.Node = castTo<Rule.Node>(node);
      while (ancestor && ancestor.type !== 'ClassBody') {
        ancestor = ancestor.parent;
      }
      return ancestor?.body.filter((member) => member.type === 'MethodDefinition' && member.key.type === 'Identifier' && member.key.name === name) ?? [];
    }

    function getVariableNodes(identifier: Identifier): Node[] {
      const variable = sourceCode.getScope(identifier).references.find((reference) => reference.identifier === identifier)?.resolved;
      return variable?.defs.flatMap((definition): Node[] => {
        if (definition.type === 'FunctionName') {
          return [definition.node];
        }

        if (definition.type !== 'Variable' || !definition.node.init) {
          return [];
        }

        const initializer = definition.node.init;
        return isContentFactory(initializer)
          ? [initializer, ...variable.references.flatMap((reference) => getUses(castTo<TSESTree.Node>(reference.identifier)))]
          : [initializer];
      }) ?? [];
    }

    return {
      CallExpression(node: CallExpression): void {
        const name = getCalleeName(node) ?? '';
        const [argument] = node.arguments;
        if (NOTICE_FUNCTION_NAMES.has(name)) {
          reportButtons(argument);
        } else if (name === DELAYED_NOTICE_FUNCTION_NAME && argument?.type === 'ObjectExpression') {
          reportButtons(argument.properties.find((property) => property.type === 'Property' && property.key.type === 'Identifier' && property.key.name === 'content'));
        }
      },
      NewExpression(node: NewExpression): void {
        if (isClassName(node.callee, NOTICE_CLASS_NAME)) {
          reportButtons(node.arguments[0]);
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Forbid a button built by hand in a notice, in favor of the `buttons` option of `PluginNoticeComponent.showNotice()`'
    },
    messages: {
      [MESSAGE_ID]: 'A button built by hand in a notice touches the next one, and a long label is cut off at the notice\'s edge. Pass it through the `buttons` option of `PluginNoticeComponent.showNotice()`, or build the row with `createNoticeButtons()` from `@mnaoumov/obsidian-lib/notice-buttons`.'
    },
    schema: [],
    type: 'problem'
  }
};

/**
 * Reads the name a call is made by: the function's name, or the method's for a member call.
 *
 * @param node - The call.
 * @returns The name, or `null` for a computed or otherwise unnamed callee.
 */
function getCalleeName(node: CallExpression): null | string {
  if (node.callee.type === 'Identifier') {
    return node.callee.name;
  }

  return node.callee.type === 'MemberExpression' && !node.callee.computed && node.callee.property.type === 'Identifier'
    ? node.callee.property.name
    : null;
}

/**
 * Finds the call an element or a fragment takes part in, as its receiver (`fragment.append(...)`) or an argument
 * (`addButton(fragment)`).
 *
 * @param identifier - The reference to the variable holding it.
 * @returns The call and the variable keeping its result, if any, or nothing when the reference is used otherwise.
 */
function getUses(identifier: TSESTree.Node): Node[] {
  const parent = ensureNonNullable(identifier.parent);
  const call = parent.type === AST_NODE_TYPES.MemberExpression && parent.object === identifier ? parent.parent : parent;
  if (call.type !== AST_NODE_TYPES.CallExpression && call.type !== AST_NODE_TYPES.NewExpression) {
    return [];
  }

  return castTo<Node[]>(call.parent.type === AST_NODE_TYPES.VariableDeclarator ? [call, call.parent.id] : [call]);
}

function isButtonTag(argument: Expression | SpreadElement | undefined): boolean {
  return argument?.type === 'Literal' && argument.value === BUTTON_TAG;
}

/**
 * Tells whether a node names a class, directly or as a member of a namespace.
 *
 * @param node - The callee of a `new`.
 * @param className - The class name.
 * @returns Whether it does.
 */
function isClassName(node: Node, className: string): boolean {
  return (node.type === 'Identifier' && node.name === className)
    || (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier' && node.property.name === className);
}

function isContentFactory(node: Expression): boolean {
  return node.type === 'CallExpression' && CONTENT_FACTORY_NAMES.has(getCalleeName(node) ?? '');
}

function isHandMadeButton(node: Node): boolean {
  return node.type === 'NewExpression' ? isClassName(node.callee, BUTTON_COMPONENT_CLASS_NAME) : node.type === 'CallExpression'
    && CREATE_ELEMENT_FUNCTION_NAMES.has(getCalleeName(node) ?? '')
    && isButtonTag(node.arguments[0]);
}
