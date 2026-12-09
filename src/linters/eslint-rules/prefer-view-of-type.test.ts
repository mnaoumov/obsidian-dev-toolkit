import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import {
  afterAll,
  describe,
  it
} from 'vitest';

import {
  DEFERRED_FILTER_MESSAGE_ID,
  FIRST_LEAF_VIEW_MESSAGE_ID,
  preferViewOfType
} from './prefer-view-of-type.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester();

ruleTester.run('prefer-view-of-type', toRuleTesterModule(preferViewOfType), {
  invalid: [
    {
      code: 'const view = this.app.workspace.getLeavesOfType(\'search\')[0]?.view;',
      errors: [{ column: 14, messageId: FIRST_LEAF_VIEW_MESSAGE_ID }],
      name: 'the optional view of the first leaf'
    },
    {
      code: 'const view = workspace.getLeavesOfType(VIEW_TYPE)[0].view;',
      errors: [{ messageId: FIRST_LEAF_VIEW_MESSAGE_ID }],
      name: 'the view of the first leaf'
    },
    {
      code: 'const view = workspace.getLeavesOfType(VIEW_TYPE)?.[0]?.[\'view\'];',
      errors: [{ messageId: FIRST_LEAF_VIEW_MESSAGE_ID }],
      name: 'an optional element and a computed view'
    },
    {
      code: 'const view = workspace.getLeavesOfType(VIEW_TYPE).at(0)?.view;\nconst other = workspace.getLeavesOfType(VIEW_TYPE).first()?.view;',
      errors: [{ messageId: FIRST_LEAF_VIEW_MESSAGE_ID }, { messageId: FIRST_LEAF_VIEW_MESSAGE_ID }],
      name: 'at(0) and first()'
    },
    {
      code: 'const leaf = app.workspace.getLeavesOfType(\'search\').find((leaf) => !leaf.isDeferred);',
      errors: [{ column: 14, messageId: DEFERRED_FILTER_MESSAGE_ID }],
      name: 'a find skipping deferred leaves'
    },
    {
      code: 'const leaves = workspace.getLeavesOfType(VIEW_TYPE).filter(function (leaf) { return leaf.isDeferred === false; });',
      errors: [{ messageId: DEFERRED_FILTER_MESSAGE_ID }],
      name: 'a filter with a function comparing to false'
    },
    {
      code: 'const leaf = workspace.getLeavesOfType(VIEW_TYPE).find((leaf) => leaf.view instanceof SearchView && !leaf?.isDeferred);\nconst other = workspace.getLeavesOfType(VIEW_TYPE).find((leaf) => false == leaf.isDeferred);',
      errors: [{ messageId: DEFERRED_FILTER_MESSAGE_ID }, { messageId: DEFERRED_FILTER_MESSAGE_ID }],
      name: 'a test joined with && and a reversed comparison'
    }
  ],
  valid: [
    {
      code: 'const view = getLoadedViewOfType(app, \'search\');\nconst leaf = await loadLeafOfType(app, VIEW_TYPE);',
      name: 'the view-of-type helpers'
    },
    {
      code: 'const leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];\nawait workspace.revealLeaf(leaf);\nconst count = workspace.getLeavesOfType(VIEW_TYPE).length;',
      name: 'the first leaf itself, and the leaf count'
    },
    {
      code: 'const view = workspace.getLeavesOfType(VIEW_TYPE)[1]?.view;\nconst other = workspace.getLeavesOfType(VIEW_TYPE).at(index)?.view;\nconst last = workspace.getLeavesOfType(VIEW_TYPE).at(-1)?.view;\nconst third = workspace.getLeavesOfType(VIEW_TYPE).last()?.view;\nconst fourth = workspace.getLeavesOfType(VIEW_TYPE).at()?.view;',
      name: 'another element than the first'
    },
    {
      code: 'for (const leaf of workspace.getLeavesOfType(VIEW_TYPE)) {\n  use(leaf.view);\n}\nconst views = workspace.getLeavesOfType(VIEW_TYPE).map((leaf) => leaf.view);\nconst el = workspace.getLeavesOfType(VIEW_TYPE)[0]?.containerEl;',
      name: 'every leaf, and another property of the first'
    },
    {
      code: 'const view = leaves[0]?.view;\nconst first = getLeaves()[0]?.view;\nconst other = workspace[method](VIEW_TYPE)[0]?.view;\nconst fourth = workspace.getLeavesOfType(VIEW_TYPE)[key]?.view;',
      name: 'an array that is not a getLeavesOfType call'
    },
    {
      code: 'class Leaf {\n  #view = null;\n\n  read(): void {\n    use(this.getLeavesOfType(VIEW_TYPE)[0].#view);\n  }\n}',
      name: 'a private field named view'
    },
    {
      code: 'const leaf = workspace.getLeavesOfType(VIEW_TYPE).find((leaf) => leaf.isDeferred);\nconst other = workspace.getLeavesOfType(VIEW_TYPE).find((leaf) => leaf.view === view);\nconst third = workspace.getLeavesOfType(VIEW_TYPE).find((leaf) => !leaf.pinned || !leaf.isDeferred);\nconst fourth = workspace.getLeavesOfType(VIEW_TYPE).find((leaf) => leaf.isDeferred !== true);',
      name: 'a find that does not skip deferred leaves this way'
    },
    {
      code: 'const leaf = workspace.getLeavesOfType(VIEW_TYPE).find(isLoaded);\nconst other = workspace.getLeavesOfType(VIEW_TYPE).find(function (leaf) { if (leaf.pinned) { return true; } return leaf.isDeferred; });\nconst third = workspace.getLeavesOfType(VIEW_TYPE).find((leaf) => { return; });\nconst fourth = leaves.find((leaf) => !leaf.isDeferred);\nconst fifth = workspace.getLeavesOfType(VIEW_TYPE).some((leaf) => !leaf.isDeferred);\nconst sixth = find();',
      name: 'a callback that is not inline, another receiver or method, or no member call'
    }
  ]
});
