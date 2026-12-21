import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import dedent from 'dedent';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterAll,
  describe,
  expect,
  it
} from 'vitest';

import {
  deprecatedPluginNoticeOnly,
  findPluginRoot,
  isDeprecatedPlugin,
  MESSAGE_ID
} from './deprecated-plugin-notice-only.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'deprecated-plugin-notice-only');
const FAILING_PLUGIN_FILE = join(FIXTURES_FOLDER, 'failing', 'src', 'plugin.ts');
const PASSING_PLUGIN_FILE = join(FIXTURES_FOLDER, 'passing', 'src', 'plugin.ts');
const NOT_DEPRECATED_PLUGIN_FILE = join(FIXTURES_FOLDER, 'not-deprecated', 'src', 'plugin.ts');
const NO_PLUGIN_FILE = join(FIXTURES_FOLDER, 'no-plugin.ts');
const DEPRECATED_FILE = join(FIXTURES_FOLDER, 'failing', 'src', 'feature.ts');

const ruleTester = new RuleTester();

ruleTester.run('deprecated-plugin-notice-only', toRuleTesterModule(deprecatedPluginNoticeOnly), {
  invalid: [
    {
      code: readFileSync(FAILING_PLUGIN_FILE, 'utf-8'),
      errors: [{ data: { name: 'addCommand' }, messageId: MESSAGE_ID }],
      filename: FAILING_PLUGIN_FILE,
      name: 'the failing fixture: a deprecated plugin with a command'
    },
    {
      code: dedent`
        this.registerEvent(this.app.vault.on('rename', () => {}));
        this.registerDomEvent(document, 'click', () => {});
        this.registerInterval(window.setInterval(() => {}, 1000));
        this.addRibbonIcon('dice', 'Roll', () => {});
        this.addStatusBarItem();
        this.registerView('view', (leaf) => leaf.view);
        this.registerEditorExtension([]);
        this.registerMarkdownPostProcessor(() => {});
        this.registerMarkdownCodeBlockProcessor('x', () => {});
        this.registerObsidianProtocolHandler('x', () => {});
        this.registerHoverLinkSource('x', { defaultMod: true, display: 'X' });
        this.registerExtensions(['x'], 'view');
        component['registerEditorSuggest'](suggest);
      `,
      errors: [
        { data: { name: 'registerEvent' }, messageId: MESSAGE_ID },
        { data: { name: 'registerDomEvent' }, messageId: MESSAGE_ID },
        { data: { name: 'registerInterval' }, messageId: MESSAGE_ID },
        { data: { name: 'addRibbonIcon' }, messageId: MESSAGE_ID },
        { data: { name: 'addStatusBarItem' }, messageId: MESSAGE_ID },
        { data: { name: 'registerView' }, messageId: MESSAGE_ID },
        { data: { name: 'registerEditorExtension' }, messageId: MESSAGE_ID },
        { data: { name: 'registerMarkdownPostProcessor' }, messageId: MESSAGE_ID },
        { data: { name: 'registerMarkdownCodeBlockProcessor' }, messageId: MESSAGE_ID },
        { data: { name: 'registerObsidianProtocolHandler' }, messageId: MESSAGE_ID },
        { data: { name: 'registerHoverLinkSource' }, messageId: MESSAGE_ID },
        { data: { name: 'registerExtensions' }, messageId: MESSAGE_ID },
        { data: { name: 'registerEditorSuggest' }, messageId: MESSAGE_ID }
      ],
      filename: DEPRECATED_FILE,
      name: 'every registering method, on any receiver, a string-literal member included'
    },
    {
      code: dedent`
        import { FooCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/foo-command-handler';
        import { ViewRegistrarComponent } from '@mnaoumov/obsidian-lib/components/view-registrar-component';
        import { CommandHandlerComponent } from '@mnaoumov/obsidian-lib/components/command-handler-component';
        new FooCommandHandler();
        new ViewRegistrarComponent();
        new CommandHandlerComponent();
        export class BarCommandHandler extends FooCommandHandler {}
        export const Baz = class extends FooCommandHandler {};
      `,
      errors: [
        { data: { name: 'FooCommandHandler' }, messageId: MESSAGE_ID },
        { data: { name: 'ViewRegistrarComponent' }, messageId: MESSAGE_ID },
        { data: { name: 'CommandHandlerComponent' }, messageId: MESSAGE_ID },
        { data: { name: 'FooCommandHandler' }, messageId: MESSAGE_ID },
        { data: { name: 'FooCommandHandler' }, messageId: MESSAGE_ID }
      ],
      filename: DEPRECATED_FILE,
      name: 'the obsidian-lib registrars, command handlers and feature components'
    },
    {
      code: dedent`
        import * as lib from '@mnaoumov/obsidian-lib';
        new lib.EditorSuggestRegistrar();
        export class FooCommandHandler extends lib.EditorCommandHandler {}
      `,
      errors: [
        { data: { name: 'EditorSuggestRegistrar' }, messageId: MESSAGE_ID },
        { data: { name: 'EditorCommandHandler' }, messageId: MESSAGE_ID }
      ],
      filename: DEPRECATED_FILE,
      name: 'an obsidian-lib class reached through a namespace import'
    }
  ],
  valid: [
    {
      code: readFileSync(PASSING_PLUGIN_FILE, 'utf-8'),
      filename: PASSING_PLUGIN_FILE,
      name: 'the passing fixture: the notice-only shape'
    },
    {
      code: readFileSync(NOT_DEPRECATED_PLUGIN_FILE, 'utf-8'),
      filename: NOT_DEPRECATED_PLUGIN_FILE,
      name: 'a plugin that is not deprecated keeps its features'
    },
    {
      code: 'this.addCommand({ callback: () => {}, id: \'x\', name: \'X\' });',
      filename: NO_PLUGIN_FILE,
      name: 'a file in no plugin'
    },
    {
      code: dedent`
        import { FooCommandHandler } from './foo-command-handler.ts';
        import * as lib from '@mnaoumov/obsidian-lib';
        import Default from '@mnaoumov/obsidian-lib/default';
        new FooCommandHandler();
        export class BarCommandHandler extends FooCommandHandler {}
        new lib.PluginSuggestionComponent();
        new lib['EditorSuggestRegistrar']();
        new other.EditorSuggestRegistrar();
        new Default();
        export class Baz extends Default {}
        export class Qux {}
        this[name]();
        register();
        this.addChild(child);
      `,
      filename: DEPRECATED_FILE,
      name: 'local classes, non-feature obsidian-lib classes, computed members and plain calls'
    }
  ]
});

describe('deprecated-plugin-notice-only helpers', () => {
  it('finds a plugin root from the cache on a second lookup', () => {
    const root = join(FIXTURES_FOLDER, 'failing');
    expect(findPluginRoot(FAILING_PLUGIN_FILE)).toBe(root);
    expect(findPluginRoot(DEPRECATED_FILE)).toBe(root);
  });

  it('reads no deprecation from a folder without a manifest', () => {
    expect(isDeprecatedPlugin(join(FIXTURES_FOLDER, 'missing'))).toBe(false);
  });

  it('reads no deprecation from a manifest that does not parse or has no description', () => {
    // A manifest that does not parse cannot be a committed fixture, since the formatter refuses it.
    const brokenRoot = mkdtempSync(join(tmpdir(), 'deprecated-plugin-notice-only-'));
    try {
      writeFileSync(join(brokenRoot, 'manifest.json'), '{ not json');
      expect(isDeprecatedPlugin(brokenRoot)).toBe(false);
    } finally {
      rmSync(brokenRoot, { force: true, recursive: true });
    }
    expect(isDeprecatedPlugin(join(FIXTURES_FOLDER, 'no-description'))).toBe(false);
  });
});
