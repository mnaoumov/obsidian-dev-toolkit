import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import dedent from 'dedent';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  afterAll,
  describe,
  it
} from 'vitest';

import {
  communityCommandsFromPluginBase,
  HAND_REGISTERED_MESSAGE_ID,
  MISSING_REPO_MESSAGE_ID
} from './community-commands-from-plugin-base.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'community-commands-from-plugin-base');
const FAILING_PLUGIN_FILE = join(FIXTURES_FOLDER, 'failing', 'src', 'plugin.ts');
const PASSING_PLUGIN_FILE = join(FIXTURES_FOLDER, 'passing', 'src', 'plugin.ts');
const DEPRECATED_PLUGIN_FILE = join(FIXTURES_FOLDER, 'deprecated', 'src', 'plugin.ts');
const NO_PLUGIN_FILE = join(FIXTURES_FOLDER, 'no-plugin.ts');

const ruleTester = new RuleTester();

ruleTester.run('community-commands-from-plugin-base', toRuleTesterModule(communityCommandsFromPluginBase), {
  invalid: [
    {
      code: readFileSync(FAILING_PLUGIN_FILE, 'utf-8'),
      errors: [
        { messageId: MISSING_REPO_MESSAGE_ID },
        { data: { name: 'OpenBugReportCommandHandler' }, messageId: HAND_REGISTERED_MESSAGE_ID }
      ],
      filename: FAILING_PLUGIN_FILE,
      name: 'the failing fixture: the bug command alone, registered by hand'
    },
    {
      code: dedent`
        import { OpenFeatureRequestCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/open-feature-request-command-handler';
        import { OpenDiscussionCommandHandler as Discussion } from '@mnaoumov/obsidian-lib/command-handlers/open-discussion-command-handler';
        new OpenFeatureRequestCommandHandler(params);
        new Discussion(params);
      `,
      errors: [
        { data: { name: 'OpenFeatureRequestCommandHandler' }, messageId: HAND_REGISTERED_MESSAGE_ID },
        { data: { name: 'OpenDiscussionCommandHandler' }, messageId: HAND_REGISTERED_MESSAGE_ID }
      ],
      filename: PASSING_PLUGIN_FILE,
      name: 'the other two handlers, one under another local name'
    },
    {
      code: dedent`
        import { PluginBase as Base } from '@mnaoumov/obsidian-lib/plugin/plugin';
        export default class extends Base {
          public gitHubRepo = 'owner/repo';
          public ['getGitHubRepo'](): string { return 'owner/repo'; }
        }
      `,
      errors: [{ messageId: MISSING_REPO_MESSAGE_ID }],
      filename: PASSING_PLUGIN_FILE,
      name: 'an unnamed class with no plain getGitHubRepo() method'
    }
  ],
  valid: [
    {
      code: readFileSync(PASSING_PLUGIN_FILE, 'utf-8'),
      filename: PASSING_PLUGIN_FILE,
      name: 'the passing fixture: the repository is named'
    },
    {
      code: readFileSync(DEPRECATED_PLUGIN_FILE, 'utf-8'),
      filename: DEPRECATED_PLUGIN_FILE,
      name: 'a deprecated plugin'
    },
    {
      code: readFileSync(FAILING_PLUGIN_FILE, 'utf-8'),
      filename: NO_PLUGIN_FILE,
      name: 'a file in no plugin'
    },
    {
      code: dedent`
        import * as lib from '@mnaoumov/obsidian-lib/plugin/plugin';
        import { PluginBase } from './plugin-base.ts';
        import { OpenDemoVaultCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/open-demo-vault-command-handler';
        export class Plugin extends PluginBase {}
        export class Plain {}
        new OpenDemoVaultCommandHandler(params);
        new lib.Other();
      `,
      filename: PASSING_PLUGIN_FILE,
      name: 'a local PluginBase, a class with no base and another handler'
    }
  ]
});
