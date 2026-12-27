/**
 * @file
 *
 * ESLint rule: no-raw-notice
 *
 * Reports a notice built with `new Notice(...)`. Obsidian hides such a notice one second after the mouse leaves it,
 * however much of its time was left, and runs its time in a hidden window, so it can vanish unread. It also piles up
 * and does not name the plugin that shows it. `PluginNoticeComponent.showNotice()` of `@mnaoumov/obsidian-lib` does all
 * of that right. Code with no plugin at hand calls `showAutoHideNotice()` from its `auto-hide-notice.ts`, which only
 * times the notice.
 *
 * `Notice` is the class imported from `obsidian`, under any local name, or a `Notice` member of any object
 * (`new obsidian.Notice(...)`). A class of the same name from elsewhere is not reported. Tests are not linted by it: a
 * fixture may show any notice.
 */

import type { Rule } from 'eslint';
import type {
  Identifier,
  NewExpression
} from 'estree';

/**
 * Message ID reported for a notice built with `new Notice(...)`.
 */
export const MESSAGE_ID = 'noRawNotice';

const NOTICE_CLASS_NAME = 'Notice';
const OBSIDIAN_MODULE_NAME = 'obsidian';

/**
 * ESLint rule reporting a notice built with `new Notice(...)`.
 */
export const noRawNotice: Rule.RuleModule = {
  create(context) {
    function isImportedNotice(identifier: Identifier): boolean {
      const variable = context.sourceCode.getScope(identifier).references.find((reference) => reference.identifier === identifier)?.resolved;
      return !!variable?.defs.some((definition) =>
        definition.type === 'ImportBinding'
        && definition.parent.source.value === OBSIDIAN_MODULE_NAME
        && definition.node.type === 'ImportSpecifier'
        && definition.node.imported.type === 'Identifier'
        && definition.node.imported.name === NOTICE_CLASS_NAME
      );
    }

    function isNoticeClass(callee: NewExpression['callee']): boolean {
      return callee.type === 'Identifier'
        ? isImportedNotice(callee)
        : callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier' && callee.property.name === NOTICE_CLASS_NAME;
    }

    return {
      NewExpression(node: NewExpression): void {
        if (isNoticeClass(node.callee)) {
          context.report({ messageId: MESSAGE_ID, node });
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Forbid `new Notice()`, in favor of `PluginNoticeComponent.showNotice()` or `showAutoHideNotice()`'
    },
    messages: {
      [MESSAGE_ID]: 'A notice built with `new Notice()` can vanish unread: it hides one second after the mouse leaves it, and its time runs in a hidden window. Show it with `pluginNoticeComponent.showNotice()`, or, where there is no plugin at hand, with `showAutoHideNotice()` from `@mnaoumov/obsidian-lib/auto-hide-notice`.'
    },
    schema: [],
    type: 'problem'
  }
};
