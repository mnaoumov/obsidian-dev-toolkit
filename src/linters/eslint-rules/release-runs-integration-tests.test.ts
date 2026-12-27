import { RuleTester } from 'eslint';
// eslint-disable-next-line import-x/no-rename-default -- The default export name `plugin` is too confusing.
import obsidianmd from 'eslint-plugin-obsidianmd';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  describe,
  it
} from 'vitest';

import {
  MESSAGE_ID_INTEGRATION_COMMAND_MISSING,
  releaseRunsIntegrationTests
} from './release-runs-integration-tests.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  language: 'obsidianmd/plain-text',
  plugins: { obsidianmd }
});

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'release-runs-integration-tests');

const RELEASE_JOB = 'jobs:\n  release:\n    uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-release.yml@19.3.0\n    with:\n      bump: patch\n';

const ANDROID_DATA = { input: 'android-integration-command', script: 'test:integration:android' };
const DESKTOP_DATA = { input: 'integration-command', script: 'test:integration:desktop' };

interface FixtureCase {
  readonly code: string;
  readonly filename: string;
}

function readFixture(kind: 'failing' | 'passing-reason' | 'passing'): FixtureCase {
  const filename = join(FIXTURES_FOLDER, kind, '.github', 'workflows', 'release.yml');
  return { code: readFileSync(filename, 'utf-8'), filename };
}

// Another workflow text in the failing fixture's repository, which has a cross-platform suite.
function withSuite(code: string): FixtureCase {
  return { code, filename: join(FIXTURES_FOLDER, 'failing', '.github', 'workflows', 'other.yml') };
}

ruleTester.run('release-runs-integration-tests', releaseRunsIntegrationTests, {
  invalid: [
    {
      ...readFixture('failing'),
      errors: [
        { column: 11, data: DESKTOP_DATA, endLine: 13, line: 13, messageId: MESSAGE_ID_INTEGRATION_COMMAND_MISSING },
        { column: 11, data: ANDROID_DATA, endLine: 13, line: 13, messageId: MESSAGE_ID_INTEGRATION_COMMAND_MISSING }
      ],
      name: 'the failing fixture: a cross-platform suite and neither command'
    },
    {
      ...withSuite(`${RELEASE_JOB}      integration-command: npm run test:integration:desktop\n`),
      errors: [{ data: ANDROID_DATA, line: 3, messageId: MESSAGE_ID_INTEGRATION_COMMAND_MISSING }],
      name: 'the desktop command alone'
    },
    {
      ...withSuite(`# No integration-command:\n${RELEASE_JOB}      integration-command: ''\n      android-integration-command: npm run test:integration:android\n`),
      errors: [{ data: DESKTOP_DATA, line: 4, messageId: MESSAGE_ID_INTEGRATION_COMMAND_MISSING }],
      name: 'an empty command, and a comment that gives no reason'
    },
    {
      ...withSuite(`# No \`integration-command\`: the runner has no display.\n${RELEASE_JOB}`),
      errors: [{ data: ANDROID_DATA, line: 4, messageId: MESSAGE_ID_INTEGRATION_COMMAND_MISSING }],
      name: 'a reason for the desktop command, which does not cover the Android one'
    }
  ],
  valid: [
    { ...readFixture('passing'), name: 'the passing fixture: both commands' },
    { ...readFixture('passing-reason'), name: 'the passing fixture: the Android command left out with its reason' },
    { code: RELEASE_JOB, filename: join(FIXTURES_FOLDER, 'missing', '.github', 'workflows', 'release.yml'), name: 'a repository with no source folder' },
    { ...withSuite(RELEASE_JOB.replace('bump: patch', 'tag: 1.0.0')), name: 'a release of a pushed tag, which runs no suite' },
    { ...withSuite(RELEASE_JOB.replace('obsidian-plugin-release', 'obsidian-plugin-ci')), name: 'another workflow of the toolkit' },
    { ...withSuite('jobs:\n  odd: 1\n  odder:\n    steps: []\n'), name: 'jobs that call no workflow' },
    { ...withSuite('jobs: none\n'), name: 'jobs that are not a map' },
    { ...withSuite('- just\n- a list\n'), name: 'a document that is not a map' },
    { ...withSuite(`${RELEASE_JOB}  : [\n`), name: 'a file that is not valid YAML' }
  ]
});
