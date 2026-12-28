/**
 * @file
 *
 * ESLint rule: no-dispatch-input-on-other-triggers
 *
 * Reports a GitHub workflow job that calls a reusable workflow and passes it a value built from `inputs` (or
 * `github.event.inputs`) for a `boolean` or `number` input, while the workflow has a trigger other than
 * `workflow_dispatch` and `workflow_call`. On that other trigger (a tag push, a published release) the `inputs`
 * context is empty, so the input receives `''`, and `GitHub` refuses the whole run before any job starts
 * (`evaluate reusable workflow inputs: ... Unexpected value ''`). A guarded form (`inputs.dry-run == true`,
 * `inputs.dry-run || false`) starts, but then runs with a value nobody chose: a tag-push run of a plugin's release
 * workflow did so and failed later, refusing an already-published release. Both are reported.
 *
 * The called input's type decides: a `string` input takes `''` without complaint, so it is left alone. The types of
 * this package's own reusable workflows come from {@link TOOLKIT_WORKFLOW_INPUT_TYPES}, which a unit test holds equal
 * to the repository's workflow files; a local `./.github/workflows/<name>.yml` is read from disk; any other called
 * workflow is not resolvable and is left alone, so the rule under-reports rather than guesses.
 *
 * Runs on the `obsidianmd/plain-text` language and parses the text with `yaml` itself, like `pages-deploy-own-job`.
 * A file that is not valid YAML, or not shaped like a workflow, is left alone.
 */

import type { Rule } from 'eslint';
import type {
  Pair,
  YAMLMap
} from 'yaml';

import { readFileSync } from 'node:fs';
import {
  dirname,
  join
} from 'node:path';
import {
  isMap,
  isScalar,
  isSeq,
  parse,
  parseDocument
} from 'yaml';

/**
 * Message ID reported at a `with:` value built from `inputs` under a workflow with another trigger.
 */
export const MESSAGE_ID_DISPATCH_INPUT_ON_OTHER_TRIGGER = 'dispatchInputOnOtherTrigger';

/**
 * The type of a reusable workflow's `workflow_call` input.
 */
export type WorkflowInputType = 'boolean' | 'number' | 'string';

/**
 * The `workflow_call` input types of this package's reusable workflows, by file name. `GitHub` reads a called
 * workflow at the ref a caller pins, which the npm package does not carry, so the types are restated here;
 * `no-dispatch-input-on-other-triggers.test.ts` fails when they differ from `.github/workflows/`.
 */
export const TOOLKIT_WORKFLOW_INPUT_TYPES: Readonly<Record<string, Readonly<Record<string, WorkflowInputType>>>> = {
  'obsidian-plugin-attest-release-assets.yml': {
    'runs-on': 'string',
    'tag': 'string'
  },
  'obsidian-plugin-ci.yml': {
    'coverage-badge': 'boolean',
    'coverage-badge-branch': 'string',
    'coverage-badge-metric': 'string',
    'docs-site': 'boolean',
    'gate-command': 'string',
    'install-command': 'string',
    'node-version': 'string',
    'node-version-file': 'string',
    'package-manager': 'string',
    'runs-on': 'string'
  },
  'obsidian-plugin-release.yml': {
    'android-integration-command': 'string',
    'attest': 'boolean',
    'build-command': 'string',
    'bump': 'string',
    'demo-vault': 'boolean',
    'draft': 'boolean',
    'dry-run': 'boolean',
    'gate-command': 'string',
    'install-command': 'string',
    'integration-command': 'string',
    'node-version': 'string',
    'node-version-file': 'string',
    'package-manager': 'string',
    'pages-workflow': 'string',
    'probe': 'boolean',
    'runs-on': 'string',
    'tag': 'string'
  }
};

const INPUT_TYPES: ReadonlySet<unknown> = new Set(['boolean', 'number', 'string']);
const DISPATCH_TRIGGERS: ReadonlySet<string> = new Set(['workflow_call', 'workflow_dispatch']);
const EXPRESSION_REGEXP = /\$\{\{[\s\S]*?\}\}/gu;
const INPUTS_REFERENCE_REGEXP = /(?<![\w-])inputs\s*[.[]/u;
const TOOLKIT_WORKFLOWS_PREFIX = 'mnaoumov/obsidian-dev-toolkit/.github/workflows/';
const LOCAL_WORKFLOW_PREFIX = './';

/**
 * ESLint rule reporting a value built from `inputs` passed to a reusable workflow's `boolean` or `number` input in a
 * workflow that also runs on a trigger where `inputs` is empty.
 */
export const noDispatchInputOnOtherTriggers: Rule.RuleModule = {
  create(context) {
    return {
      Document(): void {
        const document = parseDocument(context.sourceCode.text);
        if (document.errors.length > 0 || !isMap(document.contents)) {
          return;
        }

        const otherTrigger = getTriggers(document.contents.get('on')).find((trigger) => !DISPATCH_TRIGGERS.has(trigger));
        if (otherTrigger === undefined) {
          return;
        }

        const jobs = document.contents.get('jobs');
        if (!isMap(jobs)) {
          return;
        }

        const repositoryRoot = dirname(dirname(dirname(context.filename)));
        for (const job of jobs.items) {
          if (!isMap(job.value)) {
            continue;
          }

          const usesValue: unknown = job.value.get('uses');
          const withMap: unknown = job.value.get('with');
          if (typeof usesValue !== 'string' || !isMap(withMap)) {
            continue;
          }

          const uses = usesValue.trim();
          const inputTypes = resolveInputTypes(uses, repositoryRoot);
          if (!inputTypes) {
            continue;
          }

          reportJob({ context, inputTypes, job, trigger: otherTrigger, uses, withMap });
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Disallow passing `inputs` to a reusable workflow\'s boolean or number input in a workflow that also runs on a trigger where `inputs` is empty'
    },
    messages: {
      [MESSAGE_ID_DISPATCH_INPUT_ON_OTHER_TRIGGER]: 'Job `{{job}}` passes `{{value}}` to the {{type}} input `{{input}}` of `{{workflow}}`, but this workflow also runs on `{{trigger}}`, where `inputs` is empty: the input gets `\'\'`, and the run fails before it starts (`Unexpected value \'\'`) or, behind a guard, runs with a value nobody chose. Run this workflow from `workflow_dispatch` only, and move the `{{trigger}}` trigger to a workflow of its own.'
    },
    schema: [],
    type: 'problem'
  }
};

interface ReportJobParams {
  readonly context: Rule.RuleContext;
  readonly inputTypes: Readonly<Record<string, WorkflowInputType>>;
  readonly job: Pair;
  readonly trigger: string;
  readonly uses: string;
  readonly withMap: YAMLMap;
}

/**
 * Reads the `workflow_call` input types of a workflow file's text.
 *
 * @param text - The workflow file's text.
 * @returns The input types by name, or `null` when the text is not a workflow with a `workflow_call` trigger. An input
 *   without a valid `type` is left out.
 */
export function readWorkflowCallInputTypes(text: string): null | Record<string, WorkflowInputType> {
  let workflow: unknown;
  try {
    workflow = parse(text);
  } catch {
    return null;
  }

  const on = readRecord(readRecord(workflow)?.['on']);
  const workflowCall = on?.['workflow_call'];
  if (workflowCall === undefined) {
    return null;
  }

  const inputTypes: Record<string, WorkflowInputType> = {};
  for (const [name, input] of Object.entries(readRecord(readRecord(workflowCall)?.['inputs']) ?? {})) {
    const type = readRecord(input)?.['type'];
    if (INPUT_TYPES.has(type)) {
      inputTypes[name] = type as WorkflowInputType;
    }
  }
  return inputTypes;
}

function getTriggers(on: unknown): string[] {
  if (typeof on === 'string') {
    return [on];
  }

  if (isSeq(on)) {
    return on.items.filter(isScalar).map((item) => String(item.value));
  }

  if (isMap(on)) {
    return on.items.map((item) => String(item.key));
  }

  return [];
}

function hasInputsReference(value: string): boolean {
  for (const match of value.matchAll(EXPRESSION_REGEXP)) {
    if (INPUTS_REFERENCE_REGEXP.test(match[0])) {
      return true;
    }
  }
  return false;
}

function readRecord(value: unknown): null | Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Readonly<Record<string, unknown>> : null;
}

function reportJob(params: ReportJobParams): void {
  const { context, inputTypes, job, trigger, uses, withMap } = params;
  for (const item of withMap.items) {
    if (!isScalar(item.value) || typeof item.value.value !== 'string' || !hasInputsReference(item.value.value)) {
      continue;
    }

    const input = String(item.key);
    const type = inputTypes[input];
    if (type !== 'boolean' && type !== 'number') {
      continue;
    }

    /* v8 ignore next -- A node `parseDocument` built from source text always carries its range. */
    const [start, end] = item.value.range ?? [0, 0];
    context.report({
      data: {
        input,
        job: String(job.key),
        trigger,
        type,
        value: item.value.value,
        workflow: uses
      },
      loc: {
        end: context.sourceCode.getLocFromIndex(end),
        start: context.sourceCode.getLocFromIndex(start)
      },
      messageId: MESSAGE_ID_DISPATCH_INPUT_ON_OTHER_TRIGGER
    });
  }
}

function resolveInputTypes(uses: string, repositoryRoot: string): null | Readonly<Record<string, WorkflowInputType>> {
  // GitHub resolves an owner and repository case-insensitively.
  if (uses.toLowerCase().startsWith(TOOLKIT_WORKFLOWS_PREFIX)) {
    const [fileName = ''] = uses.slice(TOOLKIT_WORKFLOWS_PREFIX.length).split('@', 1);
    return TOOLKIT_WORKFLOW_INPUT_TYPES[fileName] ?? null;
  }

  if (uses.startsWith(LOCAL_WORKFLOW_PREFIX)) {
    let text: string;
    try {
      text = readFileSync(join(repositoryRoot, uses), 'utf-8');
    } catch {
      return null;
    }
    return readWorkflowCallInputTypes(text);
  }

  return null;
}
