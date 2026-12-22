import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import {
  dirname,
  join,
  relative
} from 'node:path';
import process from 'node:process';
import {
  afterAll,
  describe,
  it
} from 'vitest';

import { toPosixPath } from '../../obsidian-workarounds.ts';
import {
  DUPLICATE_MARKER_MESSAGE_ID,
  MISSING_CANARY_MESSAGE_ID,
  ORPHAN_CANARY_MESSAGE_ID,
  workaroundCanary
} from './workaround-canary.ts';

const MARKER = '// Obsidian workaround `foo-bar`, seen in Obsidian `1.15.1`.\nexport const x = 1;\n';
const CANARY = 'it(\'workaround canary foo-bar: still broken\', () => {});\n';
const MODULE_PATH = 'src/foo.ts';
const CANARY_PATH = 'src/foo.desktop.integration.test.ts';

/*
 * Each case names its fixture project through the rule's `sourceFolder` option, and the rule reads that project's
 * files from disk. They are real files, not a `vi.mock` of the reader, because this file's project runs with
 * `isolate: false`: a file earlier in the same worker that loads every rule has already imported the real reader,
 * and the mock then never applies. The fixtures sit under the working directory, which the rule resolves
 * `sourceFolder` against, in a folder `git` ignores. The files being linted stay under `src/`, because `ESLint`
 * ignores `node_modules`, so a fixture holds only the OTHER files of its project.
 */
const cacheFolder = join(process.cwd(), 'node_modules', '.cache');
mkdirSync(cacheFolder, { recursive: true });
const fixtureRoot = mkdtempSync(join(cacheFolder, 'workaround-canary-test-'));

function fixtureFolder(project: string): string {
  return toPosixPath(relative(process.cwd(), join(fixtureRoot, project)));
}

function fixturePath(project: string, path: string): string {
  return `${fixtureFolder(project)}/${path}`;
}

function writeFixture(project: string, files: Readonly<Record<string, string>>): void {
  mkdirSync(join(fixtureRoot, project), { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    const fullPath = join(fixtureRoot, project, path);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content);
  }
}

writeFixture('canary', { [CANARY_PATH]: CANARY });
writeFixture('marker', { [MODULE_PATH]: MARKER });
writeFixture('duplicate', { [CANARY_PATH]: CANARY, 'src/bar.ts': MARKER });
writeFixture('empty', {});

const EMPTY = fixtureFolder('empty');

afterAll(() => {
  rmSync(fixtureRoot, { force: true, recursive: true });
});

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

// A relative filename is resolved against the tester's working directory, which the rule reads as `context.cwd`.
const ruleTester = new RuleTester();

ruleTester.run('workaround-canary', toRuleTesterModule(workaroundCanary), {
  invalid: [
    {
      code: MARKER,
      errors: [{ data: { id: 'foo-bar', prefix: 'workaround canary', sourceFolder: EMPTY }, line: 1, messageId: MISSING_CANARY_MESSAGE_ID }],
      filename: MODULE_PATH,
      name: 'a marker with no canary',
      options: [{ sourceFolder: EMPTY }]
    },
    {
      code: MARKER,
      errors: [{ data: { id: 'foo-bar', prefix: 'workaround canary', sourceFolder: 'src' }, line: 1, messageId: MISSING_CANARY_MESSAGE_ID }],
      filename: MODULE_PATH,
      name: 'the default source folder'
    },
    {
      code: MARKER,
      errors: [{
        data: { id: 'foo-bar', paths: `${MODULE_PATH}, ${fixturePath('duplicate', 'src/bar.ts')}` },
        messageId: DUPLICATE_MARKER_MESSAGE_ID
      }],
      filename: MODULE_PATH,
      name: 'a marker whose id is marked in another module',
      options: [{ sourceFolder: fixtureFolder('duplicate') }]
    },
    {
      code: `${MARKER}\n${MARKER}`,
      errors: [
        { messageId: MISSING_CANARY_MESSAGE_ID },
        { messageId: DUPLICATE_MARKER_MESSAGE_ID },
        { messageId: MISSING_CANARY_MESSAGE_ID },
        { messageId: DUPLICATE_MARKER_MESSAGE_ID }
      ],
      filename: MODULE_PATH,
      name: 'one module marking the same id twice, with no canary',
      options: [{ sourceFolder: EMPTY }]
    },
    {
      code: `\n${CANARY}`,
      errors: [{ data: { id: 'foo-bar' }, line: 2, messageId: ORPHAN_CANARY_MESSAGE_ID }],
      filename: CANARY_PATH,
      name: 'a canary naming no marker',
      options: [{ sourceFolder: EMPTY }]
    }
  ],
  valid: [
    {
      code: MARKER,
      filename: MODULE_PATH,
      name: 'a marker with its canary',
      options: [{ sourceFolder: fixtureFolder('canary') }]
    },
    {
      code: CANARY,
      filename: CANARY_PATH,
      name: 'a canary with its marker',
      options: [{ sourceFolder: fixtureFolder('marker') }]
    },
    { code: 'export const y = 2;', filename: 'src/other.ts', name: 'a file with neither' },
    { code: MARKER, filename: 'src/foo.test.ts', name: 'a marker in a unit test file is not read' }
  ]
});
