import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import dedent from 'dedent';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  afterAll,
  describe,
  expect,
  it
} from 'vitest';

import {
  codeBlockLanguagePrefix,
  getCodeBlockLanguagePrefix,
  MESSAGE_ID
} from './code-block-language-prefix.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'code-block-language-prefix');
const FAILING_FILE = join(FIXTURES_FOLDER, 'failing', 'src', 'code-button.ts');
const PASSING_FILE = join(FIXTURES_FOLDER, 'passing', 'src', 'code-button.ts');
const NO_NAME_FILE = join(FIXTURES_FOLDER, 'no-name', 'src', 'main.ts');
const NO_PLUGIN_FILE = join(FIXTURES_FOLDER, 'code-button.ts');
const PREFIX = 'codescript-toolkit';

interface ExpectedError {
  readonly data: Readonly<Record<string, string>>;
  readonly messageId: typeof MESSAGE_ID;
}

function toErrors(...languages: string[]): ExpectedError[] {
  return languages.map((language) => ({ data: { language, prefix: PREFIX }, messageId: MESSAGE_ID }));
}

const typedRuleTester = new RuleTester({
  languageOptions: {
    parserOptions: {
      projectService: true,
      // eslint-disable-next-line unicorn/name-replacements -- `tsconfigRootDir` is a `typescript-eslint` parser option.
      tsconfigRootDir: FIXTURES_FOLDER
    }
  }
});

typedRuleTester.run('code-block-language-prefix (typed)', toRuleTesterModule(codeBlockLanguagePrefix), {
  invalid: [
    {
      code: readFileSync(FAILING_FILE, 'utf-8'),
      errors: toErrors('code-button'),
      filename: FAILING_FILE,
      name: 'the failing fixture: a language held in an imported constant'
    },
    {
      code: dedent`
        for (const language of ['code-button', 'codescript-toolkit-button'] as const) {
          plugin.registerMarkdownCodeBlockProcessor(language, handler);
        }
      `,
      errors: toErrors('code-button'),
      filename: FAILING_FILE,
      name: 'one of several known languages'
    }
  ],
  valid: [
    {
      code: readFileSync(PASSING_FILE, 'utf-8'),
      filename: PASSING_FILE,
      name: 'the passing fixture: a language that starts with the plugin name'
    },
    {
      code: dedent`
        declare const language: string;
        declare const maybeLanguage: 'code-button' | number;
        plugin.registerMarkdownCodeBlockProcessor(language, handler);
        plugin.registerMarkdownCodeBlockProcessor(maybeLanguage, handler);
      `,
      filename: FAILING_FILE,
      name: 'a language that is not known'
    }
  ]
});

const ruleTester = new RuleTester();

ruleTester.run('code-block-language-prefix', toRuleTesterModule(codeBlockLanguagePrefix), {
  invalid: [
    {
      code: dedent`
        this.registerMarkdownCodeBlockProcessor('code-button', handler);
        registrar.registerMarkdownCodeBlockProcessor({ handler, language: 'codescript-toolkits' });
        this.plugin?.registerMarkdownCodeBlockProcessor('fix-require-modules', handler);
      `,
      errors: toErrors('code-button', 'codescript-toolkits', 'fix-require-modules'),
      filename: FAILING_FILE,
      name: 'a generic language, the name with no hyphen after it, and the plugin id'
    }
  ],
  valid: [
    {
      code: dedent`
        this.registerMarkdownCodeBlockProcessor('codescript-toolkit', handler);
        this.registerMarkdownCodeBlockProcessor('codescript-toolkit-button', handler);
        this.registerMarkdownCodeBlockProcessor(language, handler);
        this.registerMarkdownCodeBlockProcessor(1, handler);
        this.registerMarkdownCodeBlockProcessor();
        this.registerMarkdownCodeBlockProcessor({ ...rest, ['language']: 'other', 'handler': handler, handle });
        this['registerMarkdownCodeBlockProcessor']('other', handler);
        this.registerMarkdownPostProcessor('other');
        registerMarkdownCodeBlockProcessor('other', handler);
      `,
      filename: FAILING_FILE,
      name: 'the plugin name, unknown languages and other calls'
    },
    {
      code: 'this.registerMarkdownCodeBlockProcessor(\'code-button\', handler);',
      filename: FAILING_FILE,
      name: 'an old name in the allowedLanguages option',
      options: [{ allowedLanguages: ['code-button'] }]
    },
    {
      code: 'this.registerMarkdownCodeBlockProcessor(\'other\', handler);',
      filename: NO_NAME_FILE,
      name: 'a plugin whose manifest has no name'
    },
    {
      code: 'this.registerMarkdownCodeBlockProcessor(\'other\', handler);',
      filename: NO_PLUGIN_FILE,
      name: 'a file in no plugin'
    }
  ]
});

describe('getCodeBlockLanguagePrefix', () => {
  it.each([
    ['CodeScript Toolkit', 'codescript-toolkit'],
    ['Folder notes', 'folder-notes'],
    ['Explorer Multi-Select', 'explorer-multi-select'],
    ['Reader\'s Notes 2.0', 'reader-s-notes-2-0'],
    ['!', '']
  ])('should turn %j into %j', (pluginName, expected) => {
    expect(getCodeBlockLanguagePrefix(pluginName)).toBe(expected);
  });
});
