import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import {
  afterAll,
  describe,
  it
} from 'vitest';

import {
  MESSAGE_ID,
  noStaleModalCloseSelector,
  SUGGESTION_MESSAGE_ID
} from './no-stale-modal-close-selector.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester();

interface ExpectedError {
  readonly messageId: typeof MESSAGE_ID;
  readonly suggestions: readonly ExpectedSuggestion[];
}

interface ExpectedSuggestion {
  readonly messageId: typeof SUGGESTION_MESSAGE_ID;
  readonly output: string;
}

/**
 * Builds the expected error for one report whose suggestion yields `output`.
 *
 * @param output - The code after the suggestion is applied.
 * @returns The expected error.
 */
function errorWithSuggestion(output: string): ExpectedError {
  return {
    messageId: MESSAGE_ID,
    suggestions: [{ messageId: SUGGESTION_MESSAGE_ID, output }]
  };
}

/* eslint-disable no-template-curly-in-string, obsidian-dev-toolkit/no-stale-modal-close-selector -- The cases below are source code held in strings, and the failing ones name the old class alone on purpose. */
ruleTester.run('no-stale-modal-close-selector', toRuleTesterModule(noStaleModalCloseSelector), {
  invalid: [
    {
      code: 'modalEl.querySelector(".modal-close-button")?.click();',
      errors: [errorWithSuggestion('modalEl.querySelector(":is(.modal-close-button, .modal-header-button)")?.click();')],
      name: 'the old class alone'
    },
    {
      code: 'document.querySelectorAll(".modal-container .modal-close-button");',
      errors: [errorWithSuggestion('document.querySelectorAll(".modal-container :is(.modal-close-button, .modal-header-button)");')],
      name: 'the old class under a container'
    },
    {
      code: 'const CLOSE_BUTTON_SELECTOR = ".modal-close-button";',
      errors: [errorWithSuggestion('const CLOSE_BUTTON_SELECTOR = ":is(.modal-close-button, .modal-header-button)";')],
      name: 'a selector held in a constant'
    },
    {
      code: 'document.querySelector(`${modalSelector} .modal-close-button`);',
      errors: [errorWithSuggestion('document.querySelector(`${modalSelector} :is(.modal-close-button, .modal-header-button)`);')],
      name: 'a template literal with an expression'
    },
    {
      code: 'find(".a .modal-close-button, .b .modal-close-button");',
      errors: [
        errorWithSuggestion('find(".a :is(.modal-close-button, .modal-header-button), .b :is(.modal-close-button, .modal-header-button)");')
      ],
      name: 'the old class twice in one selector list'
    },
    {
      code: 'find(".modal-close-button, .modal-header-buttons");',
      errors: [errorWithSuggestion('find(":is(.modal-close-button, .modal-header-button), .modal-header-buttons");')],
      name: 'the old class beside another class that only starts with the new name'
    }
  ],
  valid: [
    {
      code: 'modalEl.querySelector(".modal-close-button, .modal-header-button")?.click();',
      name: 'a selector list naming both classes'
    },
    {
      code: 'modalEl.querySelector(":scope > :is(.modal-close-button, .modal-header-button)")?.click();',
      name: 'both classes inside :is()'
    },
    {
      code: 'modalEl.querySelector(".modal-header-button")?.click();',
      name: 'the new class alone'
    },
    {
      code: 'document.querySelectorAll(".modal-close-button:not(.modal-header-button)").length;',
      name: 'the old class matched on purpose'
    },
    {
      code: 'document.querySelector(`${modalSelector} :is(.modal-close-button, .modal-header-button)`);',
      name: 'a template literal naming both classes'
    },
    {
      code: 'document.querySelector(".modal-close-button-group");',
      name: 'another class that only starts with the old name'
    },
    {
      code: 'closeButtonEl.addClass("modal-close-button");',
      name: 'a class name, which is not a selector'
    },
    {
      code: 'setTimeout(callback, 50);',
      name: 'a literal that is not a string'
    }
  ]
});
/* eslint-enable no-template-curly-in-string, obsidian-dev-toolkit/no-stale-modal-close-selector -- End of the cases. */
