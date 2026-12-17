/**
 * @file
 *
 * Unit tests for `plugin-readme-description.ts`: the rule over the fixtures in
 * `test-fixtures/plugin-readme-description/`, and over a temporary plugin project for the edge cases.
 */

import type { LintError } from 'markdownlint';

import { lint } from 'markdownlint/promise';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import {
  afterEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import {
  PLUGIN_README_DESCRIPTION_RULE_NAME,
  pluginReadmeDescriptionRule
} from './plugin-readme-description.ts';

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'plugin-readme-description');

const DEFAULT_MANIFEST = { description: 'Renames notes.' };

const temporaryRoots: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const root of temporaryRoots.splice(0)) {
    rmSync(root, { force: true, recursive: true });
  }
});

function details(errors: readonly LintError[]): [number, null | string][] {
  return errors.map((error) => [error.lineNumber, error.errorDetail]);
}

async function lintIn(root: string, fileName = 'README.md'): Promise<LintError[]> {
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  const path = join(root, fileName);
  const results = await lint({
    config: { default: false, [PLUGIN_README_DESCRIPTION_RULE_NAME]: true },
    customRules: [pluginReadmeDescriptionRule],
    files: [path]
  });
  return results[path] ?? [];
}

function makePlugin(readme: string, manifest: object | string = DEFAULT_MANIFEST, hasMain = true): string {
  const root = mkdtempSync(join(tmpdir(), 'plugin-readme-description-'));
  temporaryRoots.push(root);
  writeFileSync(join(root, 'manifest.json'), typeof manifest === 'string' ? manifest : String(JSON.stringify(manifest)));
  if (hasMain) {
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'src', 'main.ts'), '');
  }
  writeFileSync(join(root, 'README.md'), readme);
  writeFileSync(join(root, 'CHANGELOG.md'), readme);
  return root;
}

describe('plugin-readme-description', () => {
  it('should report the failing fixture at its one-line description, naming both values', async () => {
    expect(details(await lintIn(join(FIXTURES_FOLDER, 'failing')))).toEqual([[
      5,
      'README: "Renames attachments when a note moves, with the rules of Custom Attachment Location."; manifest.json "description": "Renames attachments with Custom Attachment Location rules when a note moves.". Make them say the same.'
    ]]);
  });

  it('should pass the passing fixture, whose line differs only by markup', async () => {
    expect(await lintIn(join(FIXTURES_FOLDER, 'passing'))).toEqual([]);
  });

  it('should report a README with no one-line description at its first line', async () => {
    const root = makePlugin('# Sample\n\n## Quick start\n');
    expect(details(await lintIn(root))).toEqual([[1, 'No one-line description under the H1; add one equal to manifest.json "description": "Renames notes."']]);
  });

  it('should leave alone another Markdown file', async () => {
    const root = makePlugin('# Sample\n\nSomething else.\n');
    expect(await lintIn(root, 'CHANGELOG.md')).toEqual([]);
  });

  it('should leave alone a project that is not a plugin', async () => {
    const root = makePlugin('# Sample\n\nSomething else.\n', { description: 'Renames notes.' }, false);
    expect(await lintIn(root)).toEqual([]);
  });

  it('should leave alone a manifest with no string description', async () => {
    expect(await lintIn(makePlugin('# Sample\n\nSomething else.\n', {}))).toEqual([]);
    expect(await lintIn(makePlugin('# Sample\n\nSomething else.\n', 'null'))).toEqual([]);
  });
});
