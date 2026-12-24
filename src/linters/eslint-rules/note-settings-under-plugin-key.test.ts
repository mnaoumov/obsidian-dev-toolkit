import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import dedent from 'dedent';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
  dirname,
  join
} from 'node:path';
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

import {
  getPluginKey,
  MESSAGE_ID,
  noteSettingsUnderPluginKey
} from './note-settings-under-plugin-key.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'note-settings-under-plugin-key');
const FAILING_FILE = join(FIXTURES_FOLDER, 'failing', 'src', 'note-locale.ts');
const PASSING_FILE = join(FIXTURES_FOLDER, 'passing', 'src', 'note-locale.ts');
const NO_PLUGIN_FILE = join(FIXTURES_FOLDER, 'no-name', 'note-locale.ts');
const PLUGIN_KEY = 'readableValues';

interface ExpectedError {
  readonly data: Readonly<Record<string, string>>;
  readonly messageId: typeof MESSAGE_ID;
}

function toErrors(...keys: string[]): ExpectedError[] {
  return keys.map((key) => ({ data: { key, pluginKey: PLUGIN_KEY }, messageId: MESSAGE_ID }));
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

typedRuleTester.run('note-settings-under-plugin-key (typed)', toRuleTesterModule(noteSettingsUnderPluginKey), {
  invalid: [
    {
      code: readFileSync(FAILING_FILE, 'utf-8'),
      errors: toErrors('numberLocale'),
      filename: FAILING_FILE,
      name: 'the failing fixture: a flat property held in an imported constant'
    },
    {
      code: dedent`
        declare const frontmatter: any;
        frontmatter.pageSize;
      `,
      errors: toErrors('pageSize'),
      filename: FAILING_FILE,
      name: 'a front matter typed any'
    }
  ],
  valid: [
    {
      code: readFileSync(PASSING_FILE, 'utf-8'),
      filename: PASSING_FILE,
      name: 'the passing fixture: the same setting under the plugin\'s own property'
    },
    {
      code: dedent`
        interface Context { enclosingQuote: string; }
        declare const frontmatter: Context;
        declare const info: { frontmatter: string };
        declare const noteFrontmatter: Record<string, unknown>;
        declare const settings: { titlePropertyName: string };
        frontmatter.enclosingQuote;
        info.frontmatter.length;
        noteFrontmatter[settings.titlePropertyName];
      `,
      filename: FAILING_FILE,
      name: 'an object with no string index signature, a string, and a key the user picks'
    }
  ]
});

const ruleTester = new RuleTester();

ruleTester.run('note-settings-under-plugin-key', toRuleTesterModule(noteSettingsUnderPluginKey), {
  invalid: [
    {
      code: dedent`
        cache.frontmatter?.['readable-values'];
        cache?.['frontmatter'].readableValuesLocale;
        (cache.frontmatter ?? {}).a;
        (cache.frontmatter as Note)!.b;
        (<Note> originalFrontMatter).c.push(1);
        copy = frontmatter.d;
        frontmatter[frontmatter.e] = 1;
        !front_matter.f;
        (cache?.frontmatter).g;
      `,
      errors: toErrors('readable-values', 'readableValuesLocale', 'a', 'b', 'c', 'd', 'e', 'f', 'g'),
      filename: FAILING_FILE,
      name: 'other spellings of the plugin name, and reads through casts, defaults and optional chains'
    },
    {
      code: dedent`
        const { numberLocale, 'page-size': pageSize, tags, [key]: value, ...rest } = cache.frontmatter;
        parseFrontMatterEntry(cache.frontmatter, 'locale');
        parseFrontMatterStringArray(cache.frontmatter, 'locales');
      `,
      errors: toErrors('numberLocale', 'page-size', 'locale', 'locales'),
      filename: FAILING_FILE,
      name: 'a destructuring and the front matter parsers of Obsidian'
    }
  ],
  valid: [
    {
      code: dedent`
        frontmatter.readableValues.numberLocale;
        frontmatter.title;
        frontmatter['excalidraw-plugin'];
        frontmatter[key];
        frontmatter[0];
        frontmatter.created = 1;
        frontmatter.created ??= 1;
        delete frontmatter.created;
        settings.numberLocale;
        this.numberLocale;
        getFrontmatter().numberLocale;
        parseFrontMatterEntry(frontmatter);
        parseFrontMatterEntry(frontmatter, /^locale$/u);
        lib.parseFrontMatterEntry(frontmatter, 'locale');
        parseEntry(frontmatter, 'locale');
        const { numberLocale } = settings;
        const [first] = frontmatter;
        const copy = frontmatter;
        let empty;
      `,
      filename: FAILING_FILE,
      name: 'the own key, standard keys, unknown keys, writes and other objects'
    },
    {
      code: 'frontmatter.author;',
      filename: FAILING_FILE,
      name: 'a key of the note\'s data, in the allowedKeys option',
      options: [{ allowedKeys: ['author'] }]
    },
    {
      code: 'frontmatter.numberLocale;',
      filename: NO_PLUGIN_FILE,
      name: 'a file in no plugin'
    }
  ]
});

describe('getPluginKey', () => {
  let pluginRoot = '';

  beforeEach(() => {
    pluginRoot = mkdtempSync(join(tmpdir(), 'note-settings-under-plugin-key-'));
  });

  afterEach(() => {
    rmSync(pluginRoot, { force: true, recursive: true });
  });

  function writePluginFile(path: string, content: string): void {
    const fullPath = join(pluginRoot, path);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content);
  }

  it('is the plugin name in camelCase, read once', () => {
    const root = join(FIXTURES_FOLDER, 'passing');
    expect(getPluginKey(root)).toBe(PLUGIN_KEY);
    expect(getPluginKey(root)).toBe(PLUGIN_KEY);
  });

  it('is null for a manifest without a name', () => {
    expect(getPluginKey(join(FIXTURES_FOLDER, 'no-name'))).toBeNull();
  });

  it('is null for a manifest that does not parse or is null', () => {
    writePluginFile('broken/manifest.json', '{ not json');
    writePluginFile('empty/manifest.json', 'null');
    expect(getPluginKey(join(pluginRoot, 'broken'))).toBeNull();
    expect(getPluginKey(join(pluginRoot, 'empty'))).toBeNull();
  });

  it('is null when `@mnaoumov/obsidian-lib` is not installed', () => {
    writePluginFile('manifest.json', '{ "name": "Sample" }');
    expect(getPluginKey(pluginRoot)).toBeNull();
  });

  it('is null when the installed `@mnaoumov/obsidian-lib` has no note settings helper', () => {
    writePluginFile('manifest.json', '{ "name": "Sample" }');
    writePluginFile('node_modules/@mnaoumov/obsidian-lib/package.json', '{ "exports": { ".": "./index.js" } }');
    expect(getPluginKey(pluginRoot)).toBeNull();
  });

  it('rethrows any other load failure', () => {
    writePluginFile('manifest.json', '{ "name": "Sample" }');
    writePluginFile('node_modules/@mnaoumov/obsidian-lib/note-settings-key.js', 'throw new Error("broken module");');
    expect(() => getPluginKey(pluginRoot)).toThrow('broken module');
  });
});
