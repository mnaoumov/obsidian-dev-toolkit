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
  MISSING_COMMAND_HANDLER_COMPONENT_MESSAGE_ID,
  MISSING_REPO_MESSAGE_ID
} from './community-commands-from-plugin-base.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'community-commands-from-plugin-base');
const FAILING_PLUGIN_FILE = join(FIXTURES_FOLDER, 'failing', 'src', 'plugin.ts');
const PASSING_PLUGIN_FILE = join(FIXTURES_FOLDER, 'passing', 'src', 'plugin.ts');
const DEPRECATED_PLUGIN_FILE = join(FIXTURES_FOLDER, 'deprecated', 'src', 'plugin.ts');
const NO_FORM_PLUGIN_FILE = join(FIXTURES_FOLDER, 'no-form', 'src', 'plugin.ts');
const OLD_LIB_PLUGIN_FILE = join(FIXTURES_FOLDER, 'old-lib', 'src', 'plugin.ts');
const NO_PLUGIN_FILE = join(FIXTURES_FOLDER, 'no-plugin.ts');

const ruleTester = new RuleTester();

ruleTester.run('community-commands-from-plugin-base', toRuleTesterModule(communityCommandsFromPluginBase), {
  invalid: [
    {
      code: readFileSync(FAILING_PLUGIN_FILE, 'utf-8'),
      errors: [
        { messageId: MISSING_REPO_MESSAGE_ID },
        { data: { name: 'OpenBugReportCommandHandler', turnOffMethodName: 'hasBugReportForm' }, messageId: HAND_REGISTERED_MESSAGE_ID }
      ],
      filename: FAILING_PLUGIN_FILE,
      name: 'the failing fixture: the bug command alone, registered by hand'
    },
    {
      code: dedent`
        import { OpenFeatureRequestCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/open-feature-request-command-handler';
        import { OpenDiscussionCommandHandler as Discussion } from '@mnaoumov/obsidian-lib/command-handlers/open-discussion-command-handler';
        import * as lib from '@mnaoumov/obsidian-lib/plugin/plugin';
        export class Plugin extends lib.PluginBase {
          protected override getGitHubRepo(): string { return 'owner/repo'; }
          protected override onloadImpl(): void {
            new OpenFeatureRequestCommandHandler(params);
            new Discussion(params);
          }
        }
      `,
      errors: [
        { data: { name: 'OpenFeatureRequestCommandHandler', turnOffMethodName: 'hasFeatureRequestForm' }, messageId: HAND_REGISTERED_MESSAGE_ID },
        { data: { name: 'OpenDiscussionCommandHandler', turnOffMethodName: 'hasDiscussions' }, messageId: HAND_REGISTERED_MESSAGE_ID }
      ],
      filename: NO_FORM_PLUGIN_FILE,
      name: 'the other two handlers beside a named repository, one under another local name'
    },
    {
      code: dedent`
        import { PluginSettingsTabComponent } from '@mnaoumov/obsidian-lib/components/plugin-settings-tab-component';
        import { PluginBase } from '@mnaoumov/obsidian-lib/plugin/plugin';
        export class Plugin extends PluginBase {
          protected override getGitHubRepo(): string { return 'owner/repo'; }
          protected override onloadImpl(): void {
            new PluginSettingsTabComponent({ 'other-key': 1, plugin: this });
          }
        }
      `,
      errors: [{ messageId: MISSING_COMMAND_HANDLER_COMPONENT_MESSAGE_ID }],
      filename: PASSING_PLUGIN_FILE,
      name: 'a settings tab with no commandHandlerComponent'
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
      code: readFileSync(NO_FORM_PLUGIN_FILE, 'utf-8'),
      filename: NO_FORM_PLUGIN_FILE,
      name: 'a plugin with no bug-report form'
    },
    {
      code: readFileSync(OLD_LIB_PLUGIN_FILE, 'utf-8'),
      filename: OLD_LIB_PLUGIN_FILE,
      name: 'a plugin on an older library'
    },
    {
      code: dedent`
        import defaultExport from '@mnaoumov/obsidian-lib/default-export';
        import { OpenDiscussionCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/open-discussion-command-handler';
        import { PluginSettingsTabComponent } from '@mnaoumov/obsidian-lib/components/plugin-settings-tab-component';
        import { PluginBase } from '@mnaoumov/obsidian-lib/plugin/plugin';
        export class Plugin extends PluginBase {
          protected override getGitHubRepo(): string { return 'owner/repo'; }
          protected override hasDiscussions(): boolean { return false; }
          protected override onloadImpl(): void {
            new OpenDiscussionCommandHandler({ category: 'ideas' });
            new PluginSettingsTabComponent({ ...this.params });
            new PluginSettingsTabComponent(this.params);
            new Map();
          }
        }
      `,
      filename: PASSING_PLUGIN_FILE,
      name: 'a handler of its own in place of the one turned off, and tab parameters written elsewhere'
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
