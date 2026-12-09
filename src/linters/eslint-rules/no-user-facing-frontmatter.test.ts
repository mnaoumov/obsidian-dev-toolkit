import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import {
  afterAll,
  describe,
  it
} from 'vitest';

import {
  MESSAGE_ID,
  noUserFacingFrontmatter
} from './no-user-facing-frontmatter.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester();

const LOCALE_FILE_NAME = 'src/i18n/locales/en.ts';

interface ExpectedError {
  readonly data: ExpectedErrorData;
  readonly messageId: string;
}

interface ExpectedErrorData {
  readonly word: string;
}

function error(word: string): ExpectedError {
  return { data: { word }, messageId: MESSAGE_ID };
}

ruleTester.run('no-user-facing-frontmatter', toRuleTesterModule(noUserFacingFrontmatter), {
  invalid: [
    {
      code: 'new Notice(\'Updated the frontmatter\');',
      errors: [error('frontmatter')],
      name: 'a notice'
    },
    ...['setName', 'setText', 'appendText', 'setTitle', 'setPlaceholder', 'setTooltip'].map((methodName) => ({
      code: `setting.${methodName}('Frontmatter merge strategy');`,
      errors: [error('Frontmatter')],
      name: `the first argument of ${methodName}`
    })),
    {
      code: 'setting.setDesc(\'How the front matter of merged notes is combined.\');',
      errors: [error('front matter')],
      name: 'a setting description that does not say properties'
    },
    {
      // eslint-disable-next-line no-template-curly-in-string -- The fixture is source code holding a template literal.
      code: 'containerEl.createEl(\'p\', { text: `Read ${count} front-matter keys` });',
      errors: [error('front-matter')],
      name: 'a template literal in createEl text'
    },
    {
      code: 'createDiv({ \'text\': \'frontmatter\' }); el.createSpan({ text: \'Frontmatter\' });',
      errors: [error('frontmatter'), error('Frontmatter')],
      name: 'createDiv and createSpan text, with a string-literal key'
    },
    {
      code: 'this.addCommand({ id: \'copy\', name: \'Copy frontmatter\', callback });',
      errors: [error('frontmatter')],
      name: 'a command name'
    },
    {
      code: 'new Notice(ok ? \'Frontmatter saved\' : \'Saved \' + \'frontmatter\');',
      errors: [error('Frontmatter'), error('frontmatter')],
      name: 'a conditional and a concatenation'
    },
    {
      code: 'export const en = { notice: { saved: \'Frontmatter saved\' }, setting: { name: \'Frontmatter\' } };',
      errors: [error('Frontmatter'), error('Frontmatter')],
      filename: LOCALE_FILE_NAME,
      name: 'translation values'
    },
    {
      code: 'export const en = { description: \'How the frontmatter is combined.\' };',
      errors: [error('frontmatter')],
      filename: LOCALE_FILE_NAME,
      name: 'a translated description that does not say properties'
    },
    {
      code: 'new Notice(\'Keep the frontmatter delimiters, and the frontmatter.\');',
      errors: [error('frontmatter')],
      name: 'only the words outside a phrase the project allows',
      options: [{ allowedPhrases: ['frontmatter delimiters'] }]
    }
  ],
  valid: [
    {
      code: 'setting.setDesc(\'How the properties of merged notes are combined (frontmatter).\');',
      name: 'a setting description that also says properties'
    },
    {
      code: 'setting.setDesc(\'Merged \' + \'frontmatter. \' + \'Applies to every property.\');',
      name: 'a concatenated setting description that also says properties'
    },
    {
      code: 'new Notice(\'Properties (the YAML frontmatter at the top of the note) were merged.\');',
      name: 'the gloss'
    },
    {
      code: 'new Notice(\'Install Frontmatter Markdown Links or Preserve Frontmatter Formatting\');',
      name: 'the plugin names about the YAML itself'
    },
    {
      code: 'const cache = app.metadataCache.getFileCache(file)?.frontmatter; console.log(\'frontmatter\'); // frontmatter',
      name: 'code, a log message and a comment'
    },
    {
      code: 'this.addCommand({ id: \'copy-frontmatter\', name: \'Copy properties\' }); someCall({ text: \'frontmatter\' });',
      name: 'a command id and the text of an unknown call'
    },
    {
      code: 'setName(\'Frontmatter\'); setting[\'setName\'](\'Frontmatter\'); new Notice(...args); new Notice(message);',
      name: 'a bare function, a computed member, a spread and a variable'
    },
    {
      code: 'export const en = { settingDesc: \'How properties (frontmatter) are combined.\', [key]: \'x\', nested: { name: \'Properties\' } };',
      filename: LOCALE_FILE_NAME,
      name: 'a translated description that also says properties'
    },
    {
      code: 'new Modal(\'frontmatter\'); new Notice(count * 2); new Notice(42);',
      name: 'another constructor, a non-concatenating operator and a number'
    },
    {
      code: 'export const en = { 1: \'Properties\' };',
      filename: LOCALE_FILE_NAME,
      name: 'a numeric translation key'
    },
    {
      code: 'export const config = { label: \'Frontmatter\' };',
      filename: 'src/settings.ts',
      name: 'an object outside a translation file'
    },
    {
      code: 'new Notice(\'Keep the frontmatter delimiters\');',
      name: 'a phrase the project allows',
      options: [{ allowedPhrases: ['frontmatter delimiters'] }]
    }
  ]
});
