/**
 * @file
 *
 * Unit tests for `plugin-readme-shape.ts`: the rule over a temporary plugin project on disk. The checks themselves are
 * covered finding by finding in `readme-skeleton.test.ts`.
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
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginReadmeShapeRuleOptions } from './plugin-readme-shape.ts';

import { filmMarkup } from '../readme-skeleton.ts';
import {
  PLUGIN_README_SHAPE_RULE_NAME,
  pluginReadmeShapeRule
} from './plugin-readme-shape.ts';

const REPO = 'mnaoumov/obsidian-sample';
const SITE = 'https://mnaoumov.dev/obsidian-sample/';
const FILM = filmMarkup(REPO, 'main-flow', 'Run Do the thing, and the thing is done', '600');

const GOOD = [
  '# Sample',
  '',
  'Does the thing in one command, so the vault stays tidy.',
  '',
  FILM,
  '',
  '- Does the thing.',
  '- Undoes the thing.',
  '- Remembers the thing.',
  '',
  '## Quick start',
  '',
  '1. Install the plugin.',
  '2. Run the command.',
  '',
  `Try the demo vault [online](${SITE}) or download \`sample-demo-vault.zip\`.`,
  '',
  '## Feature tour',
  '',
  '### Doing the thing',
  '',
  'The command does the thing.',
  '',
  `More: [Doing the thing](${SITE}guides/doing-the-thing/)`,
  '',
  '## Documentation',
  '',
  `- [Full documentation](${SITE})`,
  '- [Debugging](https://mnaoumov.dev/obsidian-lib/guides/debugging/): messages for `sample` are hidden by default.',
  '',
  '## See also',
  '',
  '## Support',
  '',
  '## License',
  ''
].join('\n');

const LEGACY = '# Sample\n\nDoes the thing.\n\n## Installation\n\nInstall it.\n';

let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'plugin-readme-shape-'));
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  writeFileSync(join(root, 'manifest.json'), JSON.stringify({ id: 'sample' }));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ repository: { type: 'git', url: `git+https://github.com/${REPO}.git` } }));
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src', 'main.ts'), '');
  writeFilms({ 'main-flow.gif': 100, 'main-flow.mp4': 100, 'main-flow.png': 100 });
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { force: true, recursive: true });
});

interface LintFileOptions {
  readonly fileName?: string;
  readonly ruleOptions?: PluginReadmeShapeRuleOptions;
}

function details(errors: readonly LintError[]): [number, null | string][] {
  return errors.map((error) => [error.lineNumber, error.errorDetail]);
}

async function lintFile(content: string, options: LintFileOptions = {}): Promise<LintError[]> {
  const path = join(root, options.fileName ?? 'README.md');
  writeFileSync(path, content);
  const results = await lint({
    config: { default: false, [PLUGIN_README_SHAPE_RULE_NAME]: options.ruleOptions ?? true },
    customRules: [pluginReadmeShapeRule],
    files: [path]
  });
  return results[path] ?? [];
}

function writeFilms(files: Record<string, number>): void {
  const folder = join(root, 'images', 'films');
  rmSync(folder, { force: true, recursive: true });
  mkdirSync(folder, { recursive: true });
  for (const [name, size] of Object.entries(files)) {
    writeFileSync(join(folder, name), Buffer.alloc(size));
  }
}

describe('plugin-readme-shape', () => {
  it('should pass a README in the four-audience shape with its film files', async () => {
    expect(await lintFile(GOOD)).toEqual([]);
  });

  it('should report a README with no Quick start section at its first line', async () => {
    expect(details(await lintFile(LEGACY))).toEqual([[1, 'No ## Quick start section: the README is not in the four-audience skeleton']]);
  });

  it('should leave the skeleton of a deprecated plugin unchecked with requiresSkeleton: false', async () => {
    expect(await lintFile(LEGACY, { ruleOptions: { requiresSkeleton: false } })).toEqual([]);
    expect(await lintFile(GOOD.replace('- Remembers the thing.\n', ''), { ruleOptions: { requiresSkeleton: false } })).toEqual([]);
  });

  it('should report skeleton findings at the Quick start heading', async () => {
    const errors = await lintFile(GOOD.replace('- Remembers the thing.\n', ''));
    expect(details(errors)).toEqual([[10, 'the key features list has 2 items; the skeleton wants 3 to 5']]);
  });

  it('should report a renamed plugin, read from the manifest name, with no rebranding notice', async () => {
    writeFileSync(join(root, 'manifest.json'), JSON.stringify({ id: 'sample', name: 'Advanced Sample' }));
    expect(details(await lintFile(GOOD))).toEqual([
      [11, expect.stringContaining('formerly known as')],
      [11, expect.stringContaining('## Rebranding section')]
    ]);
    writeFileSync(join(root, 'manifest.json'), JSON.stringify({ id: 'sample', name: 'Sample' }));
    expect(await lintFile(GOOD)).toEqual([]);
  });

  it('should report film findings at the film line, in a legacy README too', async () => {
    writeFilms({ 'main-flow.gif': 100 });
    const errors = await lintFile(`${LEGACY}\n${FILM}\n`, { ruleOptions: { requiresSkeleton: false } });
    expect(details(errors)).toEqual([
      [9, 'images/films/main-flow.mp4 is missing on the default branch'],
      [9, 'images/films/main-flow.png is missing on the default branch']
    ]);
  });

  it('should report a film line whose folder is missing', async () => {
    rmSync(join(root, 'images'), { force: true, recursive: true });
    expect(await lintFile(GOOD)).toHaveLength(3);
  });

  it('should leave alone another Markdown file', async () => {
    expect(await lintFile(GOOD.replace('- Remembers the thing.\n', ''), { fileName: 'CHANGELOG.md' })).toEqual([]);
  });

  it('should leave alone a project that is not a plugin', async () => {
    rmSync(join(root, 'src', 'main.ts'));
    expect(await lintFile(GOOD.replace('- Remembers the thing.\n', ''))).toEqual([]);
    rmSync(join(root, 'manifest.json'));
    expect(await lintFile(GOOD.replace('- Remembers the thing.\n', ''))).toEqual([]);
  });

  it('should honor requiresDebuggingEntry: false', async () => {
    const readme = GOOD.replace(/- \[Debugging\].*\n/u, '');
    expect(details(await lintFile(readme))).toHaveLength(1);
    expect(await lintFile(readme, { ruleOptions: { requiresDebuggingEntry: false } })).toEqual([]);
  });

  it('should honor hasDocsSite: false', async () => {
    const startNote = 'https://github.com/mnaoumov/obsidian-sample/blob/HEAD/demo-vault/00%20Start.md';
    const readme = GOOD.replaceAll('https://mnaoumov.dev/obsidian-sample/)', () => `${startNote})`);
    expect(details(await lintFile(readme))).toHaveLength(2);
    expect(await lintFile(readme, { ruleOptions: { hasDocsSite: false } })).toEqual([]);
  });

  it.each([
    ['a repository string', 'mnaoumov/obsidian-sample'],
    ['a github: shorthand', 'github:mnaoumov/obsidian-sample'],
    ['an ssh URL', 'git@github.com:mnaoumov/obsidian-sample.git']
  ])('should read the repo from %s', async (_label, repository) => {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ repository }));
    expect(await lintFile(GOOD)).toEqual([]);
  });

  it('should fall back to the origin remote, then to the repo option', async () => {
    writeFileSync(join(root, 'package.json'), '{}');
    expect(details(await lintFile(GOOD))).toEqual([[1, 'Cannot tell the <owner>/<repo> slug: set package.json "repository", or the rule\'s "repo" option']]);
    expect(await lintFile(GOOD, { ruleOptions: { repo: REPO } })).toEqual([]);
    mkdirSync(join(root, '.git'));
    writeFileSync(join(root, '.git', 'config'), `[core]\n\tbare = false\n[remote "origin"]\n\turl = https://github.com/${REPO}.git\n`);
    expect(await lintFile(GOOD)).toEqual([]);
    writeFileSync(join(root, '.git', 'config'), '[core]\n\tbare = false\n');
    expect(await lintFile(GOOD)).toHaveLength(1);
  });

  it('should report a film named in a plain link at its own line, and a film named twice once', async () => {
    writeFilms({ 'other.gif': 100 });
    const errors = await lintFile(`${LEGACY}\nSee [the film](images/films/other.gif).\n\nAgain: [the film](images/films/other.gif).\n`, { ruleOptions: { requiresSkeleton: false } });
    expect(errors.map((error) => error.lineNumber)).toEqual([9, 9, 9, 11]);
    expect(errors[3]?.errorDetail).toBe(errors[0]?.errorDetail);
    expect(errors.map((error) => error.errorDetail).slice(1, 3)).toEqual(['images/films/other.mp4 is missing on the default branch', 'images/films/other.png is missing on the default branch']);
  });

  it('should ignore a repository and an origin that are not on GitHub', async () => {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ repository: 'https://gitlab.com/mnaoumov/obsidian-sample.git' }));
    mkdirSync(join(root, '.git'));
    writeFileSync(join(root, '.git', 'config'), '[remote "origin"]\n\turl = https://gitlab.com/mnaoumov/obsidian-sample.git\n');
    expect(details(await lintFile(GOOD))).toHaveLength(1);
  });
});
