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
  docsBuildInCi,
  MESSAGE_ID_DOCS_BUILD_NOT_IN_CI
} from './docs-build-in-ci.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  language: 'obsidianmd/plain-text',
  plugins: { obsidianmd }
});

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'docs-build-in-ci');

const DOCS_JOB = 'jobs:\n  build:\n    steps:\n      - run: npm run docs:build\n';

interface FixtureCase {
  readonly code: string;
  readonly filename: string;
}

// A workflow alone in its repository: the folder does not exist, so the rule sees no other workflow.
function alone(code: string): FixtureCase {
  return { code, filename: join(FIXTURES_FOLDER, 'missing', '.github', 'workflows', 'only.yml') };
}

function readFixture(kind: 'failing-toolkit-off' | 'failing' | 'passing-toolkit' | 'passing', name: string): FixtureCase {
  const filename = join(FIXTURES_FOLDER, kind, '.github', 'workflows', name);
  return { code: readFileSync(filename, 'utf-8'), filename };
}

ruleTester.run('docs-build-in-ci', docsBuildInCi, {
  invalid: [
    {
      ...readFixture('failing', 'build-pages.yml'),
      errors: [{
        column: 14,
        endColumn: 32,
        endLine: 16,
        line: 16,
        messageId: MESSAGE_ID_DOCS_BUILD_NOT_IN_CI
      }],
      name: 'the failing fixture: a Pages workflow beside a CI that runs only the gate'
    },
    {
      ...alone(`on: workflow_dispatch\n${DOCS_JOB}`),
      errors: [{ line: 5, messageId: MESSAGE_ID_DOCS_BUILD_NOT_IN_CI }],
      name: 'a dispatch-only build with no other workflow'
    },
    {
      ...alone(`on: [release, workflow_dispatch]\n${DOCS_JOB}`),
      errors: [{ line: 5, messageId: MESSAGE_ID_DOCS_BUILD_NOT_IN_CI }],
      name: 'triggers as a list, none of them a push or a pull request'
    },
    {
      ...alone(`on:\n  push:\n    tags: ['*']\n${DOCS_JOB}`),
      errors: [{ line: 7, messageId: MESSAGE_ID_DOCS_BUILD_NOT_IN_CI }],
      name: 'a push of tags alone, which is a release'
    },
    {
      ...alone(DOCS_JOB),
      errors: [{ line: 4, messageId: MESSAGE_ID_DOCS_BUILD_NOT_IN_CI }],
      name: 'no trigger at all'
    },
    {
      ...alone(`on: workflow_dispatch\n${DOCS_JOB}  ci:\n    uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-ci.yml@20.0.0\n`),
      errors: [{ line: 5, messageId: MESSAGE_ID_DOCS_BUILD_NOT_IN_CI }],
      name: 'the toolkit CI workflow called by hand only'
    },
    {
      ...readFixture('failing-toolkit-off', 'build-pages.yml'),
      errors: [{ line: 16, messageId: MESSAGE_ID_DOCS_BUILD_NOT_IN_CI }],
      name: 'the failing fixture: the CI calls the toolkit workflow with docs-site off'
    }
  ],
  valid: [
    { ...readFixture('passing', 'build-pages.yml'), name: 'the passing fixture: the CI has a docs:build step' },
    { ...readFixture('passing-toolkit', 'build-pages.yml'), name: 'the passing fixture: the CI calls the toolkit workflow' },
    { ...readFixture('failing', 'ci.yml'), name: 'a CI workflow that builds no site, which is reported at the Pages workflow' },
    { ...alone(`on: push\n${DOCS_JOB}`), name: 'a build on every push' },
    { ...alone(`on: [workflow_dispatch, pull_request]\n${DOCS_JOB}`), name: 'a build on every pull request' },
    { ...alone(`on:\n  push:\n    branches: [main]\n    tags: ['*']\n${DOCS_JOB}`), name: 'a build on a push of branches and tags' },
    { ...alone(`on: workflow_dispatch\n${DOCS_JOB.replace('docs:build', 'docs:build-api')}`), name: 'a script whose name only starts with docs:build' },
    { ...alone('jobs:\n  odd:\n    steps: none\n  odder:\n    steps:\n      - plain\n      - uses: actions/checkout@v6\n      - run: 1\n  oddest: 1\n'), name: 'jobs that are not shaped like a job with steps' },
    { ...alone('jobs: none\n'), name: 'jobs that are not a map' },
    { ...alone('- just\n- a list\n'), name: 'a document that is not a map' },
    { ...alone(`${DOCS_JOB}  : [\n`), name: 'a file that is not valid YAML' }
  ]
});
