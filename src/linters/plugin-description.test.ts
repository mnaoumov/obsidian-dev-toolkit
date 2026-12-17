import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  describe,
  expect,
  it
} from 'vitest';

import {
  findReadmeDescriptionLine,
  findVagueDescriptionPhrases,
  isPluginRoot,
  normalizeMarkdownDescription
} from './plugin-description.ts';

describe('normalizeMarkdownDescription', () => {
  it.each([
    ['a plain description', 'Renames notes.', 'Renames notes.'],
    ['code spans', 'Works with `Smart Rename` and ``a `b` c``.', 'Works with Smart Rename and a `b` c.'],
    ['links and images', 'See [the docs](https://x.y/) and ![logo](a.png).', 'See the docs and logo.'],
    ['strong and emphasis', '**Bold**, __bold__, *em* and _em_ text.', 'Bold, bold, em and em text.'],
    ['snake_case and a*b left alone', 'Keeps snake_case_name and a*b*c.', 'Keeps snake_case_name and a*b*c.'],
    ['a code span holding emphasis markers', 'Matches `*.md` and `__init__`.', 'Matches *.md and __init__.'],
    ['backslash escapes', String.raw`Handles \*stars\* and \_under\_.`, 'Handles *stars* and _under_.'],
    ['whitespace', '  Renames   notes\tfast.  ', 'Renames notes fast.']
  ])('should unwrap %s', (_label, markdown, expected) => {
    expect(normalizeMarkdownDescription(markdown)).toBe(expected);
  });
});

describe('findReadmeDescriptionLine', () => {
  it('should skip blank, badge and comment lines after the H1', () => {
    const lines = [
      '<!-- top -->',
      '# Sample',
      '',
      '[![Release](https://img.shields.io/x)](https://github.com/x) [![Coverage](https://img.shields.io/y)](https://github.com/y)',
      '![Static](https://img.shields.io/z)',
      '<!-- markdownlint-disable MD033 -->',
      '',
      'Renames notes.'
    ];
    expect(findReadmeDescriptionLine(lines)).toEqual({ index: 7, text: 'Renames notes.' });
  });

  it('should return null without an H1', () => {
    expect(findReadmeDescriptionLine(['Renames notes.'])).toBeNull();
  });

  it('should return null when a heading or an HTML block comes first', () => {
    expect(findReadmeDescriptionLine(['# Sample', '', '## Quick start', 'Text.'])).toBeNull();
    expect(findReadmeDescriptionLine(['# Sample', '', '<a href="x"><img src="y"></a>', 'Text.'])).toBeNull();
  });

  it('should return null when nothing follows the H1', () => {
    expect(findReadmeDescriptionLine(['# Sample', ''])).toBeNull();
  });
});

describe('findVagueDescriptionPhrases', () => {
  it.each([
    ['Does a lot of things with notes.', 'a lot of things'],
    ['Allows to rename notes.', 'allows to'],
    ['Adds various commands.', 'various'],
    ['Adds USEFUL commands.', 'useful'],
    ['Enhances debugging experience.', 'experience.']
  ])('should find the phrase in %j', (description, phrase) => {
    expect(findVagueDescriptionPhrases(description)).toEqual([phrase]);
  });

  it.each([
    'Renames notes keeping the previous title in existing links.',
    'Sample Description.',
    'Shows the experienced user a usefulness score.',
    'Allows tokens to expire.'
  ])('should find nothing in %j', (description) => {
    expect(findVagueDescriptionPhrases(description)).toEqual([]);
  });
});

describe('isPluginRoot', () => {
  it('should need both manifest.json and src/main.ts', () => {
    const root = mkdtempSync(join(tmpdir(), 'plugin-description-'));
    try {
      expect(isPluginRoot(root)).toBe(false);
      writeFileSync(join(root, 'manifest.json'), '{}');
      expect(isPluginRoot(root)).toBe(false);
      mkdirSync(join(root, 'src'));
      writeFileSync(join(root, 'src', 'main.ts'), '');
      expect(isPluginRoot(root)).toBe(true);
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });
});
