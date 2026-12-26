/**
 * @file
 *
 * ESLint rule: docs-build-in-ci
 *
 * Reports a GitHub workflow step that runs `docs:build` when no workflow of the repository builds the documentation
 * site on a branch push or a pull request. A Pages workflow triggered by a published release is then the first to build
 * the site, so a dead docs link, or a source the API reference cannot read, turns red after the version is out and stays
 * in the way of the next release.
 *
 * A workflow builds the site when a step of it runs `docs:build`, or when a job of it calls this package's
 * `obsidian-plugin-ci.yml` without `docs-site: false`: that workflow builds the site after the gate. The pin is not
 * judged here; `check-plugin` holds it on the installed release.
 *
 * Runs on the `obsidianmd/plain-text` language and parses the text with `yaml` itself, like `pages-deploy-own-job`. The
 * other workflows are read from the linted file's folder. A file that is not valid YAML, or not shaped like a workflow,
 * is left alone.
 */

import type { Rule } from 'eslint';
import type { YAMLMap } from 'yaml';

import {
  readdirSync,
  readFileSync
} from 'node:fs';
import {
  basename,
  dirname,
  join
} from 'node:path';
import {
  isMap,
  isScalar,
  isSeq,
  parseDocument
} from 'yaml';

/**
 * Message ID reported at a `docs:build` step of a repository whose CI does not build the site.
 */
export const MESSAGE_ID_DOCS_BUILD_NOT_IN_CI = 'docsBuildNotInCi';

const DOCS_BUILD_REGEXP = /(?<![\w:-])docs:build(?![\w:-])/u;
const TOOLKIT_CI_WORKFLOW_PREFIX = 'mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-ci.yml@';
const WORKFLOW_FILE_REGEXP = /\.ya?ml$/u;

interface DocsBuildStep {
  readonly end: number;
  readonly start: number;
}

/**
 * ESLint rule reporting a `docs:build` step in a repository where no push or pull request builds the site.
 */
export const docsBuildInCi: Rule.RuleModule = {
  create(context) {
    return {
      Document(): void {
        const workflow = parseWorkflow(context.sourceCode.text);
        if (!workflow) {
          return;
        }

        const steps = getDocsBuildSteps(workflow);
        if (steps.length === 0 || isBuildingDocsInCi(workflow) || hasOtherWorkflowBuildingDocsInCi(context.filename)) {
          return;
        }

        for (const step of steps) {
          context.report({
            loc: {
              end: context.sourceCode.getLocFromIndex(step.end),
              start: context.sourceCode.getLocFromIndex(step.start)
            },
            messageId: MESSAGE_ID_DOCS_BUILD_NOT_IN_CI
          });
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Require a repository that builds a documentation site to build it on a push or a pull request too'
    },
    messages: {
      [MESSAGE_ID_DOCS_BUILD_NOT_IN_CI]: 'No workflow of this repository builds the documentation site on a branch push or a pull request, so a broken site is found only here. Add a `ci.yml` that runs on `push` and `pull_request` and calls `mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-ci.yml`, or give your CI workflow a step that runs `docs:build`.'
    },
    schema: [],
    type: 'problem'
  }
};

function getDocsBuildSteps(workflow: YAMLMap): DocsBuildStep[] {
  const docsBuildSteps: DocsBuildStep[] = [];
  for (const job of getJobs(workflow)) {
    const steps = job.get('steps');
    if (!isSeq(steps)) {
      continue;
    }

    for (const step of steps.items) {
      const run = isMap(step) ? step.get('run', true) : undefined;
      if (!isScalar(run) || typeof run.value !== 'string' || !DOCS_BUILD_REGEXP.test(run.value)) {
        continue;
      }

      /* v8 ignore next -- A node `parseDocument` built from source text always carries its range. */
      const [start, end] = run.range ?? [0, 0];
      docsBuildSteps.push({ end, start });
    }
  }
  return docsBuildSteps;
}

function getJobs(workflow: YAMLMap): YAMLMap[] {
  const jobs = workflow.get('jobs');
  return isMap(jobs) ? jobs.items.map((job) => job.value).filter((job) => isMap(job)) : [];
}

function hasOtherWorkflowBuildingDocsInCi(filename: string): boolean {
  const folder = dirname(filename);
  let names: string[];
  try {
    names = readdirSync(folder);
  } catch {
    return false;
  }

  return names
    .filter((name) => WORKFLOW_FILE_REGEXP.test(name) && name !== basename(filename))
    .some((name) => {
      const workflow = parseWorkflow(readFileSync(join(folder, name), 'utf-8'));
      return workflow !== null && isBuildingDocsInCi(workflow);
    });
}

function isBuildingDocsInCi(workflow: YAMLMap): boolean {
  return isRunInCi(workflow.get('on')) && (getDocsBuildSteps(workflow).length > 0 || getJobs(workflow).some((job) => isToolkitDocsBuildJob(job)));
}

function isRunInCi(on: unknown): boolean {
  if (typeof on === 'string') {
    return isRunInCiTrigger(on);
  }

  if (isSeq(on)) {
    return on.items.some((item) => isScalar(item) && isRunInCiTrigger(item.value));
  }

  // A `push` that names tags and no branches runs on a release alone.
  return isMap(on) && on.items.some(({ key, value }) => isRunInCiTrigger(String(key)) && (!isMap(value) || !value.has('tags') || value.has('branches')));
}

function isRunInCiTrigger(trigger: unknown): boolean {
  return trigger === 'pull_request' || trigger === 'push';
}

function isToolkitDocsBuildJob(job: YAMLMap): boolean {
  const uses = job.get('uses');
  // GitHub resolves an owner and repository case-insensitively.
  return typeof uses === 'string' && uses.trim().toLowerCase().startsWith(TOOLKIT_CI_WORKFLOW_PREFIX) && job.getIn(['with', 'docs-site']) !== false;
}

function parseWorkflow(text: string): null | YAMLMap {
  const document = parseDocument(text);
  return document.errors.length === 0 && isMap(document.contents) ? document.contents : null;
}
