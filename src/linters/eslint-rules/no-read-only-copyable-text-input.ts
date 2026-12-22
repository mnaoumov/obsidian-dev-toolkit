/**
 * @file
 *
 * ESLint rule: no-read-only-copyable-text-input
 *
 * Reports a read-only single-line text box used to show a value the user may copy: `<x>.inputEl.readOnly = true`, where
 * `<x>` is a text component, in a function that also builds a copy button. A text box takes a fixed width, cuts a long
 * value off and never shows whether the whole value fits. `CopyableValueComponent` from `@mnaoumov/obsidian-lib`'s
 * `setting-components/copyable-value-component.ts` (or `SettingEx.addCopyableValue()`) shows the whole value, wrapped
 * in a selectable monospace block that takes the free width, with the copy button beside it.
 *
 * `<x>` counts as a text component when it is the parameter of a callback passed first to a method named `addText` or
 * `addSearch`, or a variable initialized with `new TextComponent(...)` or `new SearchComponent(...)`, also through a
 * chain of calls on it (`new TextComponent(el).setValue(value)`). A text area is left alone: a read-only text area that
 * selects on focus is the right control for a long multi-line text to copy by hand, and it scrolls when the text
 * overflows.
 *
 * A copy button is a call to a function or method named `setIcon` with the icon id `copy`, `clipboard-copy` or their
 * `lucide-` forms as one of its arguments: `button.setIcon('copy')` and `setIcon(el, 'lucide-copy')`. The function is
 * the outermost one around the assignment - a class method, a function declaration, or the module itself - so a text
 * box built in one `Setting` callback and a copy button built in another, both inside one `onOpen()`, are seen together.
 *
 * There is no autofix: the component replaces the text box and the copy button at once. Tests are not linted by it: a
 * fixture may build any control.
 */

import type {
  Scope as ESLintScope,
  Rule
} from 'eslint';
import type {
  AssignmentExpression,
  CallExpression,
  Expression,
  Node,
  Super
} from 'estree';

/**
 * Message ID reported for a read-only text box beside a copy button.
 */
export const MESSAGE_ID = 'noReadOnlyCopyableTextInput';

const COPY_ICON_IDS = new Set(['clipboard-copy', 'copy', 'lucide-clipboard-copy', 'lucide-copy']);
const TEXT_COMPONENT_CALLBACK_METHOD_NAMES = new Set(['addSearch', 'addText']);
const TEXT_COMPONENT_CLASS_NAMES = new Set(['SearchComponent', 'TextComponent']);

interface Frame {
  readonly copyIconCalls: CallExpression[];
  readonly readOnlyAssignments: AssignmentExpression[];
}

/**
 * ESLint rule reporting a read-only text box used to show a value to copy.
 */
export const noReadOnlyCopyableTextInput: Rule.RuleModule = {
  create(context) {
    const programFrame: Frame = { copyIconCalls: [], readOnlyAssignments: [] };
    const functionFrames: Frame[] = [];

    function currentFrame(): Frame {
      return functionFrames[0] ?? programFrame;
    }

    function enterFunction(): void {
      // A nested function belongs to its outermost function's frame.
      functionFrames.push(functionFrames.length === 0 ? { copyIconCalls: [], readOnlyAssignments: [] } : currentFrame());
    }

    function exitFunction(): void {
      const frame = functionFrames.pop();
      if (frame && functionFrames.length === 0) {
        reportFrame(frame);
      }
    }

    function reportFrame(frame: Frame): void {
      if (frame.copyIconCalls.length === 0) {
        return;
      }

      for (const node of frame.readOnlyAssignments) {
        context.report({
          messageId: MESSAGE_ID,
          node
        });
      }
    }

    return {
      'ArrowFunctionExpression': enterFunction,
      'ArrowFunctionExpression:exit': exitFunction,
      AssignmentExpression(node: AssignmentExpression & Rule.NodeParentExtension): void {
        if (isReadOnlyTextComponentAssignment(context, node)) {
          currentFrame().readOnlyAssignments.push(node);
        }
      },
      CallExpression(node: CallExpression): void {
        if (isCopyIconCall(node)) {
          currentFrame().copyIconCalls.push(node);
        }
      },
      'FunctionDeclaration': enterFunction,
      'FunctionDeclaration:exit': exitFunction,
      'FunctionExpression': enterFunction,
      'FunctionExpression:exit': exitFunction,
      'Program:exit'(): void {
        reportFrame(programFrame);
      }
    };
  },
  meta: {
    docs: {
      description: 'Disallow a read-only text box used to show a value to copy, in favour of `CopyableValueComponent`, which shows the whole value'
    },
    messages: {
      [MESSAGE_ID]: 'A read-only text box beside a copy button cuts a long value off and never shows whether it fits. Use `CopyableValueComponent` (or `SettingEx.addCopyableValue()`) from `@mnaoumov/obsidian-lib`\'s `setting-components/copyable-value-component.ts`, which shows the whole value wrapped in a selectable block, with the copy button beside it.'
    },
    schema: [],
    type: 'suggestion'
  }
};

/**
 * Finds a variable by name in a scope or the scopes around it.
 *
 * @param scope - The scope the name is used in.
 * @param name - The name.
 * @returns The variable, or `null` when it is not declared in the file.
 */
function findVariable(scope: ESLintScope.Scope, name: string): ESLintScope.Variable | null {
  let current: ESLintScope.Scope | null = scope;
  while (current) {
    const variable = current.set.get(name);
    if (variable) {
      return variable;
    }
    current = current.upper;
  }

  return null;
}

/**
 * Reads the name a call is made by: the function's name, or the method's for a member call.
 *
 * @param callee - The callee of the call.
 * @returns The name, or `null` for a computed or otherwise unnamed callee.
 */
function getCalleeName(callee: Expression | Super): null | string {
  if (callee.type === 'Identifier') {
    return callee.name;
  }

  return callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier'
    ? callee.property.name
    : null;
}

/**
 * Reads the non-computed property name of a member expression.
 *
 * @param node - The node.
 * @returns The property name, or `null` when the node is not such a member expression.
 */
function getPropertyName(node: Node): null | string {
  return node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier' ? node.property.name : null;
}

/**
 * Tells whether a call sets a copy icon.
 *
 * @param node - The call.
 * @returns Whether it is a `setIcon` call with a copy icon id among its arguments.
 */
function isCopyIconCall(node: CallExpression): boolean {
  return getCalleeName(node.callee) === 'setIcon'
    && node.arguments.some((argument) => argument.type === 'Literal' && typeof argument.value === 'string' && COPY_ICON_IDS.has(argument.value));
}

/**
 * Tells whether an assignment makes a text component's input read-only: `<x>.inputEl.readOnly = true`.
 *
 * @param context - The rule context.
 * @param node - The assignment.
 * @returns Whether it does.
 */
function isReadOnlyTextComponentAssignment(context: Rule.RuleContext, node: AssignmentExpression & Rule.NodeParentExtension): boolean {
  if (
    node.operator !== '=' || node.right.type !== 'Literal' || node.right.value !== true || getPropertyName(node.left) !== 'readOnly'
    || node.left.type !== 'MemberExpression' || getPropertyName(node.left.object) !== 'inputEl' || node.left.object.type !== 'MemberExpression'
  ) {
    return false;
  }

  const componentNode = node.left.object.object;
  if (componentNode.type !== 'Identifier') {
    return false;
  }

  const variable = findVariable(context.sourceCode.getScope(node), componentNode.name);
  return variable?.defs.some((definition) => {
    switch (definition.type) {
      case 'Parameter': {
        return isTextComponentCallback(definition.node);
      }
      case 'Variable': {
        return isTextComponentConstruction(definition.node.init);
      }
      default: {
        return false;
      }
    }
  }) ?? false;
}

/**
 * Tells whether a function is the callback passed to `addText()` or `addSearch()`, as its first argument.
 *
 * @param node - The function.
 * @returns Whether it is an argument of such a call.
 */
function isTextComponentCallback(node: Node): boolean {
  const parent = (node as Rule.Node).parent as Node | undefined;
  if (parent?.type !== 'CallExpression') {
    return false;
  }

  const calleeName = getCalleeName(parent.callee);
  return calleeName !== null && TEXT_COMPONENT_CALLBACK_METHOD_NAMES.has(calleeName) && parent.arguments[0] === node;
}

/**
 * Tells whether an expression builds a text component: `new TextComponent(...)`, also with calls chained on it.
 *
 * @param node - The expression.
 * @returns Whether it does.
 */
function isTextComponentConstruction(node: Expression | null | undefined): boolean {
  let current = node;
  while (current?.type === 'CallExpression' && current.callee.type === 'MemberExpression') {
    current = current.callee.object as Expression;
  }

  return current?.type === 'NewExpression' && current.callee.type === 'Identifier' && TEXT_COMPONENT_CLASS_NAMES.has(current.callee.name);
}
