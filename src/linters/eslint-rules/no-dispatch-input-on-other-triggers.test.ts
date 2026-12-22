import { RuleTester } from 'eslint';
// eslint-disable-next-line import-x/no-rename-default -- The default export name `plugin` is too confusing.
import obsidianmd from 'eslint-plugin-obsidianmd';
import {
  readdirSync,
  readFileSync
} from 'node:fs';
import { join } from 'node:path';
import {
  describe,
  expect,
  it
} from 'vitest';

import {
  MESSAGE_ID_DISPATCH_INPUT_ON_OTHER_TRIGGER,
  noDispatchInputOnOtherTriggers,
  readWorkflowCallInputTypes,
  TOOLKIT_WORKFLOW_INPUT_TYPES
} from './no-dispatch-input-on-other-triggers.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  language: 'obsidianmd/plain-text',
  plugins: { obsidianmd }
});

const REPOSITORY_ROOT = join(import.meta.dirname, '..', '..', '..');
const FIXTURES_FOLDER = join(REPOSITORY_ROOT, 'test-fixtures', 'no-dispatch-input-on-other-triggers');
const REPOSITORY_WORKFLOWS_FOLDER = join(REPOSITORY_ROOT, '.github', 'workflows');

interface ExpectedError {
  readonly data: Readonly<Record<string, string>>;
  readonly line: number;
  readonly messageId: string;
}

interface FixtureCase {
  readonly code: string;
  readonly filename: string;
}

function error(line: number, data: Readonly<Record<string, string>>): ExpectedError {
  return { data, line, messageId: MESSAGE_ID_DISPATCH_INPUT_ON_OTHER_TRIGGER };
}

function expression(body: string): string {
  return `\${{ ${body} }}`;
}

function readFixture(kind: 'failing' | 'passing', name: string): FixtureCase {
  const filename = join(FIXTURES_FOLDER, kind, '.github', 'workflows', name);
  return { code: readFileSync(filename, 'utf-8'), filename };
}

const RELEASE_WORKFLOW = 'mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-release.yml@16.2.0';

ruleTester.run('no-dispatch-input-on-other-triggers', noDispatchInputOnOtherTriggers, {
  invalid: [
    {
      ...readFixture('failing', 'release.yml'),
      errors: [
        error(22, {
          input: 'dry-run',
          job: 'release',
          trigger: 'push',
          type: 'boolean',
          value: expression('inputs.dry-run'),
          workflow: RELEASE_WORKFLOW
        })
      ],
      name: 'the failing fixture release.yml: a tag push beside the dispatch, with a boolean input from inputs'
    },
    {
      ...readFixture('failing', 'release-guarded.yml'),
      errors: [
        error(11, {
          input: 'dry-run',
          job: 'release',
          trigger: 'push',
          type: 'boolean',
          value: expression('inputs.dry-run == true'),
          workflow: 'MNaoumov/Obsidian-Dev-Toolkit/.github/workflows/obsidian-plugin-release.yml@16.2.0'
        }),
        error(12, {
          input: 'draft',
          job: 'release',
          trigger: 'push',
          type: 'boolean',
          value: expression('github.event.inputs.draft || false'),
          workflow: 'MNaoumov/Obsidian-Dev-Toolkit/.github/workflows/obsidian-plugin-release.yml@16.2.0'
        })
      ],
      name: 'the failing fixture release-guarded.yml: the == true and || false guards, triggers as a list'
    },
    {
      ...readFixture('failing', 'local-caller.yml'),
      errors: [
        error(18, {
          input: 'retries',
          job: 'run',
          trigger: 'schedule',
          type: 'number',
          value: expression('inputs[\'retries\']'),
          workflow: './.github/workflows/called.yml'
        }),
        error(19, {
          input: 'verbose',
          job: 'run',
          trigger: 'schedule',
          type: 'boolean',
          value: expression('inputs.verbose'),
          workflow: './.github/workflows/called.yml'
        })
      ],
      name: 'the failing fixture local-caller.yml: a local called workflow read from disk, its string input left alone'
    },
    {
      code: `on: push
jobs:
  release:
    uses: ${RELEASE_WORKFLOW}
    with:
      attest: \${{ inputs.attest }}
`,
      errors: [
        error(6, {
          input: 'attest',
          job: 'release',
          trigger: 'push',
          type: 'boolean',
          value: expression('inputs.attest'),
          workflow: RELEASE_WORKFLOW
        })
      ],
      name: 'a single trigger written as a scalar'
    }
  ],
  valid: [
    ...readdirSync(join(FIXTURES_FOLDER, 'passing', '.github', 'workflows')).map((name) => ({
      ...readFixture('passing', name),
      name: `the passing fixture ${name}`
    })),
    {
      ...readFixture('failing', 'called.yml'),
      name: 'the called workflow itself, with workflow_call as its only trigger'
    },
    {
      code: `on:
  workflow_call:
  workflow_dispatch:
jobs:
  release:
    uses: ${RELEASE_WORKFLOW}
    with:
      dry-run: \${{ inputs.dry-run }}
`,
      name: 'workflow_call beside workflow_dispatch: inputs is set on both'
    },
    {
      code: `on: push
jobs:
  release:
    uses: ${RELEASE_WORKFLOW}
    with:
      dry-run: \${{ other_inputs.dry-run }}
      draft: inputs.draft
      attest: true
`,
      name: 'no inputs reference inside an expression'
    },
    {
      code: `on: push
jobs:
  plain:
    runs-on: ubuntu-24.04
  no-with:
    uses: ${RELEASE_WORKFLOW}
  list-with:
    uses: ${RELEASE_WORKFLOW}
    with: [a]
  not-a-map: 1
`,
      name: 'jobs without a with map'
    },
    { code: 'on: push\njobs: [a]\n', name: 'jobs not shaped as a map' },
    { code: 'on: push\n', name: 'no jobs' },
    { code: 'on: 1\njobs: {}\n', name: 'an on value of another shape' },
    { code: 'on: [push, 1]\njobs: {}\n', name: 'a trigger list with a non-scalar-string item' },
    { code: '- a\n- b\n', name: 'not a mapping' },
    { code: 'on: [push\n', name: 'not valid YAML' }
  ]
});

describe('TOOLKIT_WORKFLOW_INPUT_TYPES', () => {
  it('matches the workflow_call inputs of this repository\'s reusable plugin workflows', () => {
    const actual = Object.fromEntries(
      readdirSync(REPOSITORY_WORKFLOWS_FOLDER)
        .filter((name) => name.startsWith('obsidian-plugin-'))
        .map((name) => [name, readWorkflowCallInputTypes(readFileSync(join(REPOSITORY_WORKFLOWS_FOLDER, name), 'utf-8'))])
    );
    expect(actual).toEqual(TOOLKIT_WORKFLOW_INPUT_TYPES);
  });
});

describe('readWorkflowCallInputTypes', () => {
  it('returns null for a file that is not valid YAML', () => {
    expect(readWorkflowCallInputTypes('on: [push\n')).toBeNull();
  });

  it('returns null for a workflow without a workflow_call trigger', () => {
    expect(readWorkflowCallInputTypes('on:\n  push:\n')).toBeNull();
  });

  it('returns no inputs for a workflow_call trigger without inputs', () => {
    expect(readWorkflowCallInputTypes('on:\n  workflow_call:\n')).toEqual({});
  });

  it('leaves out an input without a valid type', () => {
    expect(readWorkflowCallInputTypes('on:\n  workflow_call:\n    inputs:\n      a:\n        type: choice\n      b: 1\n      c:\n        type: number\n')).toEqual({
      c: 'number'
    });
  });
});
