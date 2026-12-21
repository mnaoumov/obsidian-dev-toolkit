import type { TestCaseError } from '@typescript-eslint/rule-tester';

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

function error(word: string): TestCaseError<string> {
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
      code: 'this.settingEx({ desc: \'How the frontmatter of merged notes is combined.\', name: \'Merge\' });',
      errors: [error('frontmatter')],
      name: 'a settings definition description that does not say properties'
    },
    {
      code: 'this.settingEx({ desc: createFragment((f) => { f.appendText(\'How the title frontmatter is written.\'); f.createEl(\'br\'); f.appendText(\'Applies to new notes.\'); }) });',
      errors: [error('frontmatter')],
      name: 'a settings definition description fragment that does not say properties'
    },
    {
      code: 'setting.setDesc(createFragment((f) => { f.appendText(\'Front matter keys.\'); f.createEl(\'b\', { text: \'frontmatter\' }); }));',
      errors: [error('Front matter'), error('frontmatter')],
      name: 'a setDesc fragment that does not say properties'
    },
    {
      code: 'this.settingEx({ name: createFragment((f) => { f.appendText(\'Properties\'); f.appendText(\'frontmatter\'); }) }); setting.setName(createFragment((f) => { f.appendText(\'Properties (frontmatter)\'); }));',
      errors: [error('frontmatter'), error('frontmatter')],
      name: 'a fragment that is not a description'
    },
    {
      code: 'this.settingEx({ desc: createFragment((f) => { appendCodeBlock(f, \'properties\'); f.appendText(\'frontmatter\'); }) }); setDesc(createFragment((f) => { f.appendText(\'properties\'); f.appendText(\'frontmatter\'); }));',
      errors: [error('frontmatter'), error('frontmatter')],
      name: 'properties only in code, and a bare setDesc'
    },
    {
      code: 'this.settingEx({ [\'desc\']: createFragment((f) => { f.appendText(\'properties\'); f.appendText(\'frontmatter\'); }) }); setting.setDesc(\'x\', createFragment((f) => { f.appendText(\'properties\'); f.appendText(\'frontmatter\'); }));',
      errors: [error('frontmatter'), error('frontmatter')],
      name: 'a computed desc key and a fragment that is not the first setDesc argument'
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
      code: 'this.settingEx({ desc: \'How properties (frontmatter) are combined.\', name: \'Merge\' });',
      name: 'a settings definition description that also says properties'
    },
    {
      code: 'this.settingEx({ desc: createFragment((f) => { f.appendText(\'Rewrites a path held in properties (frontmatter), such as \'); appendCodeBlock(f, \'source: a.md\'); f.createEl(\'br\'); f.appendText(\'Only the frontmatter value equal to the old path.\'); }) });',
      name: 'a settings definition description fragment that also says properties'
    },
    {
      code: 'setting.setDesc(createFragment((f) => { f.appendText(\'Front matter keys.\'); f.createEl(\'span\', { text: \'Applies to every property.\' }); }));',
      name: 'a setDesc fragment that also says properties'
    },
    {
      code: 'this.settingEx({ desc: createFragment((f) => { f.appendText(); f.setText(...parts); f.appendText(\'properties (frontmatter)\'); }) });',
      name: 'a description fragment with a call missing its text'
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
