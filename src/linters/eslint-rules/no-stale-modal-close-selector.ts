/**
 * @file
 *
 * ESLint rule: no-stale-modal-close-selector
 *
 * Reports a selector that names `.modal-close-button` without `.modal-header-button`. Obsidian 1.13.0 renamed the close
 * button of a dialog from the first class to the second, so on a current Obsidian the old class alone matches nothing:
 * `querySelector('.modal-close-button')?.click()` closes no dialog and throws no error, the dialog stays open, and the
 * code or the test that runs next reads it. A selector naming both classes works on every version.
 *
 * The rule reads syntax only: a string or template literal, wherever it is written, holding the old class with its
 * leading dot and not the new one. Two literals that name one class each (`querySelector('.modal-close-button') ??
 * querySelector('.modal-header-button')`) are reported too, since one selector list says the same. A selector naming
 * only the new class is left alone. It offers the rewrite as a suggestion, never an autofix, since a test may count the
 * old class on purpose; such a test writes `.modal-close-button:not(.modal-header-button)`, which says so.
 */

import type { Rule } from 'eslint';
import type {
  Literal,
  TemplateLiteral
} from 'estree';

/**
 * Message ID reported for a selector naming only the old class.
 */
export const MESSAGE_ID = 'noStaleModalCloseSelector';

/**
 * Message ID of the suggestion that makes the selector match both classes.
 */
export const SUGGESTION_MESSAGE_ID = 'matchBothClasses';

const BOTH_CLASSES_SELECTOR = ':is(.modal-close-button, .modal-header-button)';
const NEW_CLASS_REG_EXP = /\.modal-header-button(?![\w-])/;
const OLD_CLASS_REG_EXP = /\.modal-close-button(?![\w-])/;

/**
 * ESLint rule forbidding a selector that names `.modal-close-button` without `.modal-header-button`.
 */
export const noStaleModalCloseSelector: Rule.RuleModule = {
  create(context) {
    function check(node: Literal | TemplateLiteral, text: string): void {
      if (!OLD_CLASS_REG_EXP.test(text) || NEW_CLASS_REG_EXP.test(text)) {
        return;
      }

      const fixedText = context.sourceCode.getText(node).replaceAll(new RegExp(OLD_CLASS_REG_EXP, 'g'), () => BOTH_CLASSES_SELECTOR);
      context.report({
        messageId: MESSAGE_ID,
        node,
        suggest: [
          {
            fix: (fixer): Rule.Fix => fixer.replaceText(node, fixedText),
            messageId: SUGGESTION_MESSAGE_ID
          }
        ]
      });
    }

    return {
      Literal(node: Literal): void {
        if (typeof node.value === 'string') {
          check(node, node.value);
        }
      },
      TemplateLiteral(node: TemplateLiteral): void {
        check(node, node.quasis.map((quasi) => quasi.value.raw).join(' '));
      }
    };
  },
  meta: {
    docs: {
      description: 'Disallow a selector that names `.modal-close-button` without `.modal-header-button`, its name since Obsidian 1.13.0'
    },
    hasSuggestions: true,
    messages: {
      [MESSAGE_ID]: 'Obsidian 1.13.0 renamed the close button of a dialog, so `.modal-close-button` alone matches nothing and a click on it closes no dialog, with no error. Match both classes, `:is(.modal-close-button, .modal-header-button)`, and wait until the dialog is gone. To match the old class on purpose, write `.modal-close-button:not(.modal-header-button)`.',
      [SUGGESTION_MESSAGE_ID]: 'Match both `.modal-close-button` and `.modal-header-button`.'
    },
    schema: [],
    type: 'problem'
  }
};
