/**
 * @file
 *
 * ESLint rule: core-command-replacement-default-off
 *
 * Reports a `CoreCommandReplacementComponent` whose `Replace the built-in <feature>` setting does not default to
 * `false`. Taking over a built-in command moves the user's hotkeys on it to the plugin's command, so the plugin offers
 * the takeover and the user turns it on; a default of `true` takes the hotkeys on install, before the user has seen the
 * offer.
 *
 * It reads the setting from the constructor's `isEnabledProvider`: an arrow function or function expression that
 * returns a member read, such as `() => this.plugin.settings.shouldReplaceNoteComposer`. The type checker resolves the
 * property read to its declarations, and the rule reports when one of them has an initializer other than `false`
 * (a class field `shouldReplaceNoteComposer = true`, or a property of a default-settings object literal). A
 * declaration with no initializer, such as an interface member, says nothing about the default and is not reported,
 * and neither is a provider of another shape. The rule needs type information and is silent without it.
 */
import type {
  ParserServices,
  TSESTree
} from '@typescript-eslint/utils';
import type { Rule } from 'eslint';
import type {
  Declaration,
  Expression
} from 'typescript';

import { toTSESTreeNode } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/ts-estree-node';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import {
  AST_NODE_TYPES,
  TSESLint
} from '@typescript-eslint/utils';

/**
 * Message ID reported for a replacement setting that does not default to `false`.
 */
export const MESSAGE_ID = 'coreCommandReplacementDefaultOff';

const COMPONENT_NAME = 'CoreCommandReplacementComponent';
const PROVIDER_PROPERTY_NAME = 'isEnabledProvider';
const FALSE_TEXT = 'false';

/**
 * ESLint rule requiring the setting behind a `CoreCommandReplacementComponent` to default to `false`.
 */
export const coreCommandReplacementDefaultOff: Rule.RuleModule = {
  create(context) {
    type RuleContext = Readonly<TSESLint.RuleContext<typeof MESSAGE_ID, []>>;
    const tsContext = castTo<RuleContext>(context);
    const services = context.sourceCode.parserServices as ParserServices;
    const checker = services.program?.getTypeChecker();
    if (!checker) {
      return {};
    }

    return {
      NewExpression(node: Rule.Node): void {
        const newExpression = toTSESTreeNode(node) as TSESTree.NewExpression;
        if (!isComponentConstructor(newExpression.callee)) {
          return;
        }

        const settingRead = getProviderSettingRead(newExpression);
        if (!settingRead) {
          return;
        }

        const settingSymbol = checker.getSymbolAtLocation(services.esTreeNodeToTSNodeMap.get(settingRead.property));
        const initializer = (settingSymbol?.declarations ?? []).map((declaration) => getInitializer(declaration)).find((candidate) => candidate !== null);
        if (initializer && initializer.getText().trim() !== FALSE_TEXT) {
          tsContext.report({
            data: { initializer: initializer.getText().trim() },
            messageId: MESSAGE_ID,
            node: settingRead
          });
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Require the setting behind a `CoreCommandReplacementComponent` to default to `false`'
    },
    messages: {
      [MESSAGE_ID]: 'The `Replace the built-in <feature>` setting this `CoreCommandReplacementComponent` reads defaults to `{{initializer}}`; default it to `false`, so the user\'s hotkeys stay on the built-in commands until the user accepts the offer.'
    },
    schema: [],
    type: 'problem'
  }
};

/**
 * A declaration that may carry an initializer: a class field, a property assignment, a variable or a parameter.
 */
interface InitializedDeclaration extends Declaration {
  /**
   * The initializer, if any.
   */
  readonly initializer?: Expression;
}

function getInitializer(declaration: Declaration): Expression | null {
  return castTo<InitializedDeclaration>(declaration).initializer ?? null;
}

function getProviderSettingRead(newExpression: TSESTree.NewExpression): null | TSESTree.MemberExpression {
  const [params] = newExpression.arguments;
  if (params?.type !== AST_NODE_TYPES.ObjectExpression) {
    return null;
  }

  for (const property of params.properties) {
    if (
      property.type === AST_NODE_TYPES.Property && !property.computed && property.key.type === AST_NODE_TYPES.Identifier
      && property.key.name === PROVIDER_PROPERTY_NAME
    ) {
      return getReturnedMemberRead(property.value);
    }
  }

  return null;
}

function getReturnedMemberRead(provider: TSESTree.Node): null | TSESTree.MemberExpression {
  if (provider.type !== AST_NODE_TYPES.ArrowFunctionExpression && provider.type !== AST_NODE_TYPES.FunctionExpression) {
    return null;
  }

  let returned: null | TSESTree.Node = null;
  if (provider.body.type === AST_NODE_TYPES.BlockStatement) {
    const [statement] = provider.body.body;
    if (provider.body.body.length === 1 && statement?.type === AST_NODE_TYPES.ReturnStatement) {
      returned = statement.argument;
    }
  } else {
    returned = provider.body;
  }

  return returned?.type === AST_NODE_TYPES.MemberExpression ? returned : null;
}

function isComponentConstructor(callee: TSESTree.Expression): boolean {
  return callee.type === AST_NODE_TYPES.Identifier ? callee.name === COMPONENT_NAME : callee.type === AST_NODE_TYPES.MemberExpression && !callee.computed && callee.property.type === AST_NODE_TYPES.Identifier
    && callee.property.name === COMPONENT_NAME;
}
