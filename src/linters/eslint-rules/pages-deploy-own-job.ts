/**
 * @file
 *
 * ESLint rule: pages-deploy-own-job
 *
 * Reports a GitHub workflow job whose steps run both `actions/upload-pages-artifact` and `actions/deploy-pages`. In
 * that shape `deploy-pages` can look the `github-pages` artifact up before GitHub lists it, and fails with
 * `No artifacts named "github-pages" were found` (actions/deploy-pages#451, actions/deploy-pages#458); a re-run of
 * the job then fails with `Multiple artifacts named "github-pages"`, because the first attempt's upload is still
 * there. The fix is the shape of GitHub's starter Pages workflow: a `deploy` job with `needs: build` that runs only
 * `deploy-pages`.
 *
 * Runs on the `obsidianmd/plain-text` language, which hands the rule the file's text: the rule parses it with
 * `yaml` itself and reports at the `uses:` value of each `deploy-pages` step. A file that is not valid YAML, or
 * not shaped like a workflow, is not this rule's business and is left alone.
 */

import type { Rule } from 'eslint';
import type {
  Pair,
  YAMLMap
} from 'yaml';

import {
  isMap,
  isScalar,
  isSeq,
  parseDocument
} from 'yaml';

/**
 * Message ID reported at a `deploy-pages` step that shares its job with an `upload-pages-artifact` step.
 */
export const MESSAGE_ID_DEPLOY_IN_UPLOAD_JOB = 'deployInUploadJob';

const DEPLOY_PAGES_ACTION = 'actions/deploy-pages';
const UPLOAD_PAGES_ARTIFACT_ACTION = 'actions/upload-pages-artifact';

interface UsesEntry {
  readonly action: string;
  readonly end: number;
  readonly start: number;
}

/**
 * ESLint rule reporting `actions/deploy-pages` run in the same job as `actions/upload-pages-artifact`.
 */
export const pagesDeployOwnJob: Rule.RuleModule = {
  create(context) {
    return {
      Document(): void {
        const document = parseDocument(context.sourceCode.text);
        if (document.errors.length > 0 || !isMap(document.contents)) {
          return;
        }

        const jobs = document.contents.get('jobs');
        if (!isMap(jobs)) {
          return;
        }

        for (const job of jobs.items) {
          if (!isMap(job.value)) {
            continue;
          }

          const usesEntries = getUsesEntries(job.value);
          if (usesEntries.every((entry) => entry.action !== UPLOAD_PAGES_ARTIFACT_ACTION)) {
            continue;
          }

          for (const entry of usesEntries) {
            if (entry.action !== DEPLOY_PAGES_ACTION) {
              continue;
            }

            context.report({
              data: {
                job: getJobName(job)
              },
              loc: {
                end: context.sourceCode.getLocFromIndex(entry.end),
                start: context.sourceCode.getLocFromIndex(entry.start)
              },
              messageId: MESSAGE_ID_DEPLOY_IN_UPLOAD_JOB
            });
          }
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Require `actions/deploy-pages` to run in its own job, not in the job that runs `actions/upload-pages-artifact`'
    },
    messages: {
      [MESSAGE_ID_DEPLOY_IN_UPLOAD_JOB]: 'Job `{{job}}` runs `actions/deploy-pages` in the same job as `actions/upload-pages-artifact`, so the deploy can miss the artifact (`No artifacts named "github-pages" were found`). Move the deploy step to its own job with `needs: {{job}}`.'
    },
    schema: [],
    type: 'problem'
  }
};

function getAction(uses: string): string {
  const [action = ''] = uses.split('@', 1);
  // GitHub resolves an action's owner and repository case-insensitively.
  return action.trim().toLowerCase();
}

function getJobName(job: Pair): string {
  // A parsed key is a node, and a scalar node's string is its value.
  return String(job.key);
}

function getUsesEntries(job: YAMLMap): UsesEntry[] {
  const steps = job.get('steps');
  if (!isSeq(steps)) {
    return [];
  }

  const entries: UsesEntry[] = [];
  for (const step of steps.items) {
    if (!isMap(step)) {
      continue;
    }

    const uses = step.get('uses', true);
    if (!isScalar(uses) || typeof uses.value !== 'string') {
      continue;
    }

    /* v8 ignore next -- A node `parseDocument` built from source text always carries its range. */
    const [start, end] = uses.range ?? [0, 0];
    entries.push({
      action: getAction(uses.value),
      end,
      start
    });
  }

  return entries;
}
