import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import dedent from 'dedent';
import { join } from 'node:path';
import {
  afterAll,
  describe,
  it
} from 'vitest';

import {
  coreCommandReplacementDefaultOff,
  MESSAGE_ID
} from './core-command-replacement-default-off.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const typedRuleTester = new RuleTester({
  languageOptions: {
    parserOptions: {
      projectService: true,
      // eslint-disable-next-line unicorn/name-replacements -- `tsconfigRootDir` is a `typescript-eslint` parser option.
      tsconfigRootDir: join(import.meta.dirname, '../../../test-fixtures/typed-rule-tester')
    }
  }
});

const COMPONENT_DECLARATION = dedent`
  declare class CoreCommandReplacementComponent {
    public constructor(params: { isEnabledProvider: () => boolean });
  }
  declare const lib: { CoreCommandReplacementComponent: typeof CoreCommandReplacementComponent };
`;

typedRuleTester.run('core-command-replacement-default-off', toRuleTesterModule(coreCommandReplacementDefaultOff), {
  invalid: [
    {
      code: dedent`
        ${COMPONENT_DECLARATION}
        class PluginSettings {
          public shouldReplaceSwitcher = true;
        }
        declare const settings: PluginSettings;
        new CoreCommandReplacementComponent({ isEnabledProvider: () => settings.shouldReplaceSwitcher });
      `,
      errors: [{ data: { initializer: 'true' }, messageId: MESSAGE_ID }],
      name: 'a class field defaulting to true'
    },
    {
      code: dedent`
        ${COMPONENT_DECLARATION}
        const DEFAULT_SETTINGS = { shouldReplaceSwitcher: !false };
        new lib.CoreCommandReplacementComponent({
          isEnabledProvider: function isEnabled(): boolean {
            return DEFAULT_SETTINGS.shouldReplaceSwitcher;
          }
        });
      `,
      errors: [{ data: { initializer: '!false' }, messageId: MESSAGE_ID }],
      name: 'a default-settings object literal and a function expression through a namespace'
    }
  ],
  valid: [
    {
      code: dedent`
        ${COMPONENT_DECLARATION}
        class PluginSettings {
          public shouldReplaceSwitcher = false;
        }
        declare const settings: PluginSettings;
        new CoreCommandReplacementComponent({ isEnabledProvider: () => { return settings.shouldReplaceSwitcher; } });
      `,
      name: 'a class field defaulting to false'
    },
    {
      code: dedent`
        ${COMPONENT_DECLARATION}
        interface PluginSettings {
          shouldReplaceSwitcher: boolean;
        }
        declare const settings: PluginSettings;
        declare function isEnabled(): boolean;
        declare const params: { isEnabledProvider: () => boolean };
        new CoreCommandReplacementComponent({ isEnabledProvider: () => settings.shouldReplaceSwitcher });
        new CoreCommandReplacementComponent({ isEnabledProvider: isEnabled });
        new CoreCommandReplacementComponent({ isEnabledProvider: () => isEnabled() });
        new CoreCommandReplacementComponent({ isEnabledProvider() { return settings.shouldReplaceSwitcher; } });
        new CoreCommandReplacementComponent({ isEnabledProvider: () => { isEnabled(); return true; } });
        new CoreCommandReplacementComponent({ ['isEnabledProvider']: () => settings.shouldReplaceSwitcher });
        new CoreCommandReplacementComponent(params);
        new lib['CoreCommandReplacementComponent'](params);
        new CoreCommandReplacementComponent({ ...params });
        new CoreCommandReplacementComponent({ 'isEnabledProvider': () => settings.shouldReplaceSwitcher });
        new CoreCommandReplacementComponent({ isEnabledProvider: () => { isEnabled(); } });
        new CoreCommandReplacementComponent({ isEnabledProvider: () => { return; } });
        declare function getComponentClass(): typeof CoreCommandReplacementComponent;
        new (getComponentClass())({ isEnabledProvider: () => settings.shouldReplaceSwitcher });
        declare const anySettings: any;
        new CoreCommandReplacementComponent({ isEnabledProvider: () => anySettings.shouldReplaceSwitcher });
      `,
      name: 'an interface member with no default, and providers of other shapes'
    },
    {
      code: dedent`
        class PluginSettings {
          public shouldReplaceSwitcher = true;
        }
        declare const settings: PluginSettings;
        declare class OtherComponent {
          public constructor(params: { isEnabledProvider: () => boolean });
        }
        new OtherComponent({ isEnabledProvider: () => settings.shouldReplaceSwitcher });
      `,
      name: 'another component'
    }
  ]
});

const untypedRuleTester = new RuleTester();

untypedRuleTester.run('core-command-replacement-default-off (no type information)', toRuleTesterModule(coreCommandReplacementDefaultOff), {
  invalid: [],
  valid: [
    {
      code: 'new CoreCommandReplacementComponent({ isEnabledProvider: () => settings.shouldReplaceSwitcher });',
      name: 'silent without type information'
    }
  ]
});
