import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import {
  afterAll,
  describe,
  it
} from 'vitest';

import {
  MESSAGE_ID,
  noRawNotice
} from './no-raw-notice.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester();

const ERROR = { messageId: MESSAGE_ID };

ruleTester.run('no-raw-notice', toRuleTesterModule(noRawNotice), {
  invalid: [
    {
      code: 'import { Notice } from \'obsidian\'; new Notice(\'Done.\');',
      errors: [ERROR],
      name: 'a notice with the default time'
    },
    {
      code: 'import { App, Notice } from \'obsidian\'; function show(message) { const notice = new Notice(message, 0); return notice; }',
      errors: [ERROR],
      name: 'a notice with a time of its own, in a function'
    },
    {
      code: 'import { Notice as ObsidianNotice } from \'obsidian\'; new ObsidianNotice(\'Done.\');',
      errors: [ERROR],
      name: 'the class under another name'
    },
    {
      code: 'import * as obsidian from \'obsidian\'; new obsidian.Notice(\'Done.\');',
      errors: [ERROR],
      name: 'the class as a member of the module'
    }
  ],
  valid: [
    {
      code: 'import { showAutoHideNotice } from \'@mnaoumov/obsidian-lib/auto-hide-notice\'; showAutoHideNotice(\'Done.\'); this.pluginNoticeComponent.showNotice(\'Done.\');',
      name: 'the functions to use instead'
    },
    {
      code: 'import { Notice } from \'./notice.ts\'; new Notice(\'Done.\');',
      name: 'a class of the same name from another module'
    },
    {
      code: 'class Notice {} new Notice(); new Other();',
      name: 'a class of the same name in the file, and a global'
    },
    {
      code: 'import obsidian, { Modal, \'Notice\' as Quoted } from \'obsidian\'; new Modal(app); new obsidian(); new Quoted();',
      name: 'other imports'
    },
    {
      code: 'new obsidian[\'Notice\'](); new obsidian[Notice](); new obsidian.Modal(app); new (getClass())();',
      name: 'other ways to build an object'
    },
    {
      code: 'import { Notice } from \'obsidian\'; const isNotice = value instanceof Notice;',
      name: 'the class used without building a notice'
    }
  ]
});
