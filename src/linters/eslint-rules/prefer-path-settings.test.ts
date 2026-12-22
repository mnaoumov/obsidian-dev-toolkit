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
  MESSAGE_ID,
  preferPathSettings
} from './prefer-path-settings.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'prefer-path-settings');

interface Fixture {
  readonly code: string;
  readonly filename: string;
}

function readFixture(kind: 'failing' | 'passing', name: string): Fixture {
  const filename = join(FIXTURES_FOLDER, kind, name);
  return { code: readFileSync(filename, 'utf-8'), filename };
}

const ruleTester = new RuleTester();

ruleTester.run('prefer-path-settings', toRuleTesterModule(preferPathSettings), {
  invalid: [
    {
      ...readFixture('failing', 'substring-test.ts'),
      errors: [{ data: { name: 'excludedPathPatterns' }, messageId: MESSAGE_ID }],
      name: 'the failing fixture: a substring test of each entry'
    },
    {
      ...readFixture('failing', 'prefix-test.ts'),
      errors: [{ data: { name: 'excludedFolders' }, messageId: MESSAGE_ID }],
      name: 'the failing fixture: a prefix test and an equality'
    },
    {
      ...readFixture('failing', 'folder-helper.ts'),
      errors: [{ data: { name: 'headingAnchorFolders' }, messageId: MESSAGE_ID }],
      name: 'the failing fixture: the path and each entry handed to a folder helper'
    },
    {
      ...readFixture('failing', 'for-of-loop.ts'),
      errors: [{ data: { name: 'ignoredFolders' }, messageId: MESSAGE_ID }],
      name: 'the failing fixture: a for...of prefix test'
    },
    {
      ...readFixture('failing', 'regexp-from-entries.ts'),
      errors: [{ data: { name: 'excludedGlobs' }, messageId: MESSAGE_ID }],
      name: 'the failing fixture: a RegExp built from each entry'
    },
    {
      code: dedent`
        this.options.paths.find((p) => file.path.endsWith(p));
        plugin.settings.globs.every(function (glob) { return !RegExp(glob).test(path); });
        pluginSettings.pathPatterns.findIndex((pattern) => notePath == pattern);
        for (entry of options.excludedPaths) { if (entry === filePath) {} }
        for (const p of this.settingsComponent.settings.includedFolders) { matches(p, file.path); }
        this[key].settings.excludedPaths.some(() => path.startsWith('x'));
      `,
      errors: [
        { data: { name: 'paths' }, messageId: MESSAGE_ID },
        { data: { name: 'globs' }, messageId: MESSAGE_ID },
        { data: { name: 'pathPatterns' }, messageId: MESSAGE_ID },
        { data: { name: 'excludedPaths' }, messageId: MESSAGE_ID },
        { data: { name: 'includedFolders' }, messageId: MESSAGE_ID },
        { data: { name: 'excludedPaths' }, messageId: MESSAGE_ID }
      ],
      name: 'the bare names, endsWith, a RegExp call, a loose equality, a for...of target, the entry first in a call and a callback without an entry'
    }
  ],
  valid: [
    ...['path-settings.ts', 'gitignore-patterns.ts', 'root-path-strip.ts', 'url-patterns.ts', 'file-names.ts', 'settings-tab-edit.ts', 'runtime-path-list.ts'].map((name) => ({
      ...readFixture('passing', name),
      name: `the passing fixture ${name}`
    })),
    {
      ...readFixture('passing', 'allowed-name.ts'),
      name: 'the passing fixture allowed-name.ts, with the name in allowedNames',
      options: [{ allowedNames: ['sitemapPaths'] }]
    },
    {
      code: dedent`
        settings.excludedPaths.some((p) => p === '');
        settings.excludedPaths.some((p) => path === 'x' || \`y\` === notePath);
        settings.excludedPaths.some((p) => p.length > 0 && path > p);
        settings.excludedPaths.some(isExcluded);
        settings.excludedPaths.some(({ value }) => new RegExp(value).test(path));
        settings.excludedPaths.some((p) => new RegExp('x').test(p));
        settings.excludedPaths.some((p) => new Foo(p, path));
        settings.excludedPaths.some((p) => matches(path));
        settings.excludedPaths.some((p) => RegExp());
        settings.excludedPaths.some((path) => path.startsWith('x') || matches(path, path));
        settings.excludedPaths.some((p) => AnyPath.startsWith(p) || Repo.AnyPath === p);
        settings.excludedPaths['some']((p) => path.startsWith(p));
        settings.excludedPaths[method]((p) => path.startsWith(p));
        settings.excludedPaths.at((p) => path.startsWith(p));
        settings[key].some((p) => path.startsWith(p));
        getPaths().some((p) => path.startsWith(p));
        getSettings().excludedPaths.some((p) => path.startsWith(p));
        this[key].excludedPaths.some((p) => path.startsWith(p));
        listed.folders.some((p) => path.startsWith(p));
        excludedPaths.some((p) => path.startsWith(p));
        settings.Paths.some((p) => path.startsWith(p));
        settings.excludedPaths.some((p) => path[0].startsWith(p));
        settings.excludedPaths.some((p) => file[key].startsWith(p));
        settings.excludedPaths.some((p) => path.at(0) === p);
        for (const [key, p] of settings.excludedPaths) { matches(path, p); }
        for (obj.p of settings.excludedPaths) { matches(path, obj.p); }
        for (const p of settings.items) { path.startsWith(p); }
        settings.excludedPaths.includes(path);
      `,
      name: 'literal comparisons, other operators, a named callback, a destructured or absent entry, a test of the entry itself, other calls, lists not read off settings and an exact lookup'
    }
  ]
});
