/**
 * @file
 *
 * ESLint rule: no-user-facing-frontmatter
 *
 * Reports the word "frontmatter" (also "front matter" and "front-matter") in a string shown in UI: UI text calls the
 * key-value data at the top of a note "properties", as Obsidian has since 1.4, and keeps "frontmatter" for the raw YAML
 * block, code and the API. The matcher and its allowed phrases are `frontmatter-word.ts`'s, and the rule takes their
 * `allowedPhrases` option.
 *
 * Detection is best effort, by call shape, without type information. A string literal or template literal (or a `+`
 * concatenation or `? :` branch made of them) is read when it is:
 *
 * - the first argument of `new Notice(...)`;
 * - the first argument of `setName`, `setDesc`, `setText`, `appendText`, `setTitle`, `setPlaceholder` or `setTooltip`
 *   called on anything;
 * - the `text` property of an options object passed to `createEl`, `createDiv` or `createSpan`;
 * - the `name` property of the command passed to `addCommand`;
 * - any property value of a translation file under an `i18n/locales/` folder, where a plugin keeps its UI strings.
 *
 * A setting description keeps one "frontmatter" so that Obsidian's settings search finds the setting under either
 * word: the argument of `setDesc`, and a translation whose key holds `desc`, is allowed when the same text also says
 * "properties". Comments, identifiers and every other string (an API key such as `'frontmatter'`, a log message) are
 * not read. No autofix: the sentence has to be rewritten around the new word.
 */

import type { Rule } from 'eslint';
import type {
  CallExpression,
  Expression,
  NewExpression,
  Node,
  Property,
  SpreadElement
} from 'estree';

import type { FrontmatterWordRuleOptions } from '../frontmatter-word.ts';

import {
  containsPropertiesWord,
  findFrontmatterWords,
  FRONTMATTER_WORD_RULE_SCHEMA
} from '../frontmatter-word.ts';

/**
 * Message ID reported for "frontmatter" in a UI string.
 */
export const MESSAGE_ID = 'noUserFacingFrontmatter';

/**
 * The methods whose first argument is shown in UI.
 */
const UI_TEXT_METHOD_NAMES = new Set(['appendText', 'setDesc', 'setName', 'setPlaceholder', 'setText', 'setTitle', 'setTooltip']);

/**
 * The element factories whose options object carries UI text in `text`.
 */
const ELEMENT_FACTORY_NAMES = new Set(['createDiv', 'createEl', 'createSpan']);

/**
 * A translation file of a plugin.
 */
const LOCALE_FILE_REGEXP = /[\\/]i18n[\\/]locales[\\/]/u;

/**
 * A translation key that names a description.
 */
const DESCRIPTION_KEY_REGEXP = /desc/iu;

/**
 * One piece of static text in an expression, with the node it was read from.
 */
interface TextPiece {
  readonly node: Node;
  readonly text: string;
}

/**
 * ESLint rule reporting "frontmatter" in a string shown in UI.
 */
export const noUserFacingFrontmatter: Rule.RuleModule = {
  create(context) {
    const options = context.options[0] as FrontmatterWordRuleOptions | undefined;
    const allowedPhrases = options?.allowedPhrases ?? [];
    const isLocaleFile = LOCALE_FILE_REGEXP.test(context.filename);

    return {
      CallExpression(node: CallExpression): void {
        const calleeName = getCalleeName(node);
        if (calleeName === null) {
          return;
        }

        if (UI_TEXT_METHOD_NAMES.has(calleeName) && node.callee.type === 'MemberExpression') {
          inspectArgument(node.arguments[0], calleeName === 'setDesc');
          return;
        }

        const propertyName = getTextPropertyName(calleeName);
        if (propertyName === null) {
          return;
        }

        for (const argument of node.arguments) {
          if (argument.type !== 'ObjectExpression') {
            continue;
          }
          for (const property of argument.properties) {
            if (property.type === 'Property' && !property.computed && getKeyName(property.key) === propertyName) {
              inspectExpression(property.value, false);
            }
          }
        }
      },
      NewExpression(node: NewExpression): void {
        if (node.callee.type === 'Identifier' && node.callee.name === 'Notice') {
          inspectArgument(node.arguments[0], false);
        }
      },
      Property(node: Property): void {
        if (!isLocaleFile || node.value.type === 'ObjectExpression') {
          return;
        }

        const keyName = node.computed ? null : getKeyName(node.key);
        inspectExpression(node.value, keyName !== null && DESCRIPTION_KEY_REGEXP.test(keyName));
      }
    };

    function inspectArgument(argument: Expression | SpreadElement | undefined, isDescription: boolean): void {
      if (argument && argument.type !== 'SpreadElement') {
        inspectExpression(argument, isDescription);
      }
    }

    function inspectExpression(node: Node, isDescription: boolean): void {
      const pieces: TextPiece[] = [];
      collectTextPieces(node, pieces);
      if (isDescription && containsPropertiesWord(pieces.map((piece) => piece.text).join(' '))) {
        return;
      }

      for (const piece of pieces) {
        for (const match of findFrontmatterWords(piece.text, allowedPhrases)) {
          if (match.isInGloss) {
            continue;
          }
          context.report({
            data: { word: match.word },
            messageId: MESSAGE_ID,
            node: piece.node
          });
        }
      }
    }
  },
  meta: {
    docs: {
      description: 'Require UI text to say "properties", keeping "frontmatter" for the raw YAML block, code and the API'
    },
    messages: {
      [MESSAGE_ID]: 'UI text says "properties", as Obsidian does: replace "{{ word }}". Keep "frontmatter" only for the raw YAML block, code and the API; a setting description may keep it once beside "properties", for search.'
    },
    schema: FRONTMATTER_WORD_RULE_SCHEMA,
    type: 'suggestion'
  }
};

/**
 * Collects the static text pieces of a string expression: literals, template quasis, and both sides of a `+`
 * concatenation or a `? :` branch.
 *
 * @param node - The expression.
 * @param pieces - The pieces collected so far.
 */
function collectTextPieces(node: Node, pieces: TextPiece[]): void {
  switch (node.type) {
    case 'BinaryExpression': {
      if (node.operator === '+') {
        collectTextPieces(node.left, pieces);
        collectTextPieces(node.right, pieces);
      }
      break;
    }
    case 'ConditionalExpression': {
      collectTextPieces(node.consequent, pieces);
      collectTextPieces(node.alternate, pieces);
      break;
    }
    case 'Literal': {
      if (typeof node.value === 'string') {
        pieces.push({ node, text: node.value });
      }
      break;
    }
    case 'TemplateLiteral': {
      for (const templateElement of node.quasis) {
        pieces.push({ node: templateElement, text: templateElement.value.raw });
      }
      break;
    }
    default: {
      break;
    }
  }
}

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
 * Reads the name of an object property key written as an identifier or a string literal.
 *
 * @param key - The key.
 * @returns The name, or `null` for any other key.
 */
function getKeyName(key: Node): null | string {
  if (key.type === 'Identifier') {
    return key.name;
  }

  return key.type === 'Literal' && typeof key.value === 'string' ? key.value : null;
}

/**
 * Names the property of a call's options object that carries UI text.
 *
 * @param calleeName - The name the call is made by.
 * @returns `text` for an element factory, `name` for `addCommand`, or `null` for any other call.
 */
function getTextPropertyName(calleeName: string): null | string {
  if (ELEMENT_FACTORY_NAMES.has(calleeName)) {
    return 'text';
  }

  return calleeName === 'addCommand' ? 'name' : null;
}
