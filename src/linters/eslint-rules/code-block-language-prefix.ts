/**
 * @file
 *
 * ESLint rule: code-block-language-prefix
 *
 * A fenced code language a plugin registers is the plugin's name in kebab-case (`advanced-metadata-cache`), or that
 * name, a hyphen and what the block is (`codescript-toolkit-button`). A language is global to the vault and Obsidian
 * allows one processor for each, so a generic name breaks whichever plugin loads second.
 *
 * The rule reads the language a `registerMarkdownCodeBlockProcessor` call on any receiver gets: the first argument of
 * Obsidian's own method, or the `language` member of the object `@mnaoumov/obsidian-lib`'s registrar takes. With type
 * information a language held in a constant counts too, imported ones included. A language typed as a plain `string` is
 * unknown and never reported.
 *
 * The `allowedLanguages` option lists the exceptions: an old name kept as an alias, or a name owned by a plugin whose
 * code this one bundles.
 *
 * The plugin root is the nearest folder above the linted file holding `manifest.json` and `src/main.ts`. The rule does
 * nothing outside a plugin.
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

import { findPluginRoot } from './deprecated-plugin-notice-only.ts';
import { readPluginName } from './note-settings-under-plugin-key.ts';

/**
 * Message ID reported for a language that does not start with the plugin's name.
 */
export const MESSAGE_ID = 'codeBlockLanguagePrefix';

/**
 * Options of the `code-block-language-prefix` rule.
 */
export interface CodeBlockLanguagePrefixOptions {
  /**
   * Languages the plugin may register although they do not start with its name.
   */
  readonly allowedLanguages?: readonly string[];
}

const REGISTER_METHOD_NAME = 'registerMarkdownCodeBlockProcessor';
const LANGUAGE_PROPERTY_NAME = 'language';
const WORD_REG_EXP = /[\p{L}\p{M}\p{N}]+/gu;

/**
 * ESLint rule requiring the code block languages of a plugin to start with the plugin's name in kebab-case.
 */
export const codeBlockLanguagePrefix: Rule.RuleModule = {
  create(context) {
    const pluginRoot = findPluginRoot(context.filename);
    const prefix = pluginRoot === null ? '' : getCodeBlockLanguagePrefix(readPluginName(pluginRoot) ?? '');
    if (prefix === '') {
      return {};
    }

    type RuleOptions = [CodeBlockLanguagePrefixOptions?];
    type RuleContext = Readonly<TSESLint.RuleContext<typeof MESSAGE_ID, RuleOptions>>;
    const tsContext = castTo<RuleContext>(context);
    const [options] = tsContext.options;
    const allowedLanguages = new Set([...(options?.allowedLanguages ?? []), prefix]);
    const services = context.sourceCode.parserServices as Partial<ParserServices>;
    const checker = services.program?.getTypeChecker();

    // Every language the node can hold, or none when one of them is unknown.
    function getLanguages(node: TSESTree.Node): string[] {
      if (node.type === AST_NODE_TYPES.Literal) {
        return typeof node.value === 'string' ? [node.value] : [];
      }
      const tsNode = services.esTreeNodeToTSNodeMap?.get(node);
      if (!checker || !tsNode) {
        return [];
      }
      const type = checker.getTypeAtLocation(tsNode);
      const memberTypes = type.isUnion() ? type.types : [type];
      const languages = memberTypes.filter((memberType) => memberType.isStringLiteral()).map((memberType) => memberType.value);
      return languages.length === memberTypes.length ? languages : [];
    }

    return {
      CallExpression(node: Rule.Node): void {
        const { arguments: $arguments, callee } = toTSESTreeNode(node) as TSESTree.CallExpression;
        const [firstArgument] = $arguments;
        if (
          !firstArgument
          || callee.type !== AST_NODE_TYPES.MemberExpression
          || callee.property.type !== AST_NODE_TYPES.Identifier
          || callee.property.name !== REGISTER_METHOD_NAME
        ) {
          return;
        }

        const languageNode = firstArgument.type === AST_NODE_TYPES.ObjectExpression ? getLanguageMember(firstArgument) : firstArgument;
        if (languageNode === null) {
          return;
        }

        for (const language of getLanguages(languageNode)) {
          if (!allowedLanguages.has(language) && !language.startsWith(`${prefix}-`)) {
            tsContext.report({ data: { language, prefix }, messageId: MESSAGE_ID, node: languageNode });
          }
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Require a code block language a plugin registers to start with the plugin\'s name in kebab-case'
    },
    messages: {
      [MESSAGE_ID]: 'The code block language `{{language}}` does not start with this plugin\'s name, and Obsidian allows one processor for each language in a vault. Name it `{{prefix}}`, or `{{prefix}}-` and what the block is. List an old name kept as an alias in this rule\'s `allowedLanguages` option.'
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          allowedLanguages: {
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
 * Gets what the code block languages of a plugin start with: the plugin's name in kebab-case.
 *
 * Words are split only where the name splits them, so `CodeScript Toolkit` gives `codescript-toolkit`. Every other
 * character splits, an apostrophe too, as `create-obsidian-plugin` does for the language of a generated plugin.
 *
 * @param pluginName - The plugin's name, as its `manifest.json` spells it.
 * @returns The prefix, without a hyphen at its end. It is empty when the name holds no letter and no digit.
 */
export function getCodeBlockLanguagePrefix(pluginName: string): string {
  return (pluginName.normalize('NFC').match(WORD_REG_EXP) ?? []).join('-').toLowerCase();
}

function getLanguageMember(params: TSESTree.ObjectExpression): null | TSESTree.Node {
  for (const property of params.properties) {
    if (
      property.type === AST_NODE_TYPES.Property && !property.computed && property.key.type === AST_NODE_TYPES.Identifier
      && property.key.name === LANGUAGE_PROPERTY_NAME
    ) {
      return property.value;
    }
  }
  return null;
}
