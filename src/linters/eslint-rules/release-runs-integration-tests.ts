/**
 * @file
 *
 * ESLint rule: release-runs-integration-tests
 *
 * Reports a GitHub workflow job that cuts a plugin's release on CI (it calls this package's
 * `obsidian-plugin-release.yml` with `bump`) and leaves out the command of an integration suite the repository has:
 * `integration-command` for `*.desktop.*` and `*.cross-platform.*` suites, `android-integration-command` for
 * `*.android.*` and `*.cross-platform.*` ones. The called workflow runs neither suite by default, so the release is
 * green while no test has met a real Obsidian.
 *
 * A caller that leaves a command out on purpose says why in a comment, which the rule reads:
 * `# No android-integration-command: <reason>`. A comment with no reason does not count.
 *
 * Runs on the `obsidianmd/plain-text` language and parses the text with `yaml` itself, like `docs-build-in-ci`. The
 * suites are read from the `src/` of the repository that holds the workflow. A file that is not valid YAML, or not
 * shaped like a workflow, is left alone.
 */

import type { Rule } from 'eslint';
import type { YAMLMap } from 'yaml';

import { readdirSync } from 'node:fs';
import {
  dirname,
  join
} from 'node:path';
import {
  isMap,
  isScalar,
  parseDocument
} from 'yaml';

/**
 * Message ID reported at a release job that leaves out the command of an integration suite the repository has.
 */
export const MESSAGE_ID_INTEGRATION_COMMAND_MISSING = 'integrationCommandMissing';

const TOOLKIT_RELEASE_WORKFLOW_PREFIX = 'mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-release.yml@';

interface IntegrationLeg {
  readonly input: string;
  readonly reasonRegExp: RegExp;
  readonly script: string;
  readonly suiteRegExp: RegExp;
}

const INTEGRATION_LEGS: readonly IntegrationLeg[] = [
  {
    input: 'integration-command',
    reasonRegExp: /^[ \t]*#[ \t]*no `?integration-command`?:[ \t]*\S/imu,
    script: 'test:integration:desktop',
    suiteRegExp: /\.(?:cross-platform|desktop)\.integration\.test\.ts$/u
  },
  {
    input: 'android-integration-command',
    reasonRegExp: /^[ \t]*#[ \t]*no `?android-integration-command`?:[ \t]*\S/imu,
    script: 'test:integration:android',
    suiteRegExp: /\.(?:android|cross-platform)\.integration\.test\.ts$/u
  }
];

/**
 * ESLint rule reporting a CI release that leaves out an integration suite the repository has.
 */
export const releaseRunsIntegrationTests: Rule.RuleModule = {
  create(context) {
    return {
      Document(): void {
        const { text } = context.sourceCode;
        const document = parseDocument(text);
        const jobs = document.errors.length === 0 && isMap(document.contents) ? document.contents.get('jobs') : undefined;
        if (!isMap(jobs)) {
          return;
        }

        const releaseJobs = jobs.items.map((job) => job.value).filter((job) => isMap(job)).filter((job) => isBumpReleaseJob(job));
        if (releaseJobs.length === 0) {
          return;
        }

        const files = getSourceFiles(context.filename);
        const legs = INTEGRATION_LEGS.filter((leg) => files.some((file) => leg.suiteRegExp.test(file)) && !leg.reasonRegExp.test(text));
        for (const job of releaseJobs) {
          for (const leg of legs) {
            if (hasInput(job, leg.input)) {
              continue;
            }

            const uses = job.get('uses', true);
            /* v8 ignore next -- `isBumpReleaseJob` admits a scalar `uses` alone, and a node built from source text carries its range. */
            const [start, end] = (isScalar(uses) ? uses.range : null) ?? [0, 0];
            context.report({
              data: {
                input: leg.input,
                script: leg.script
              },
              loc: {
                end: context.sourceCode.getLocFromIndex(end),
                start: context.sourceCode.getLocFromIndex(start)
              },
              messageId: MESSAGE_ID_INTEGRATION_COMMAND_MISSING
            });
          }
        }
      }
    };
  },
  meta: {
    docs: {
      description: 'Require a release cut on CI to run the integration suites the repository has'
    },
    messages: {
      [MESSAGE_ID_INTEGRATION_COMMAND_MISSING]: 'This release does not run the integration suites that `{{script}}` covers, because the job sets no `{{input}}`. Add `{{input}}: npm run {{script}}` to its `with`, or state why it is left out in a comment: `# No {{input}}: <reason>`.'
    },
    schema: [],
    type: 'problem'
  }
};

function getSourceFiles(filename: string): string[] {
  const repositoryRoot = dirname(dirname(dirname(filename)));
  try {
    return readdirSync(join(repositoryRoot, 'src'), { encoding: 'utf-8', recursive: true });
  } catch {
    return [];
  }
}

function hasInput(job: YAMLMap, input: string): boolean {
  const value = job.getIn(['with', input]);
  return typeof value === 'string' && value.trim() !== '';
}

function isBumpReleaseJob(job: YAMLMap): boolean {
  const uses = job.get('uses');
  // GitHub resolves an owner and repository case-insensitively.
  return typeof uses === 'string' && uses.trim().toLowerCase().startsWith(TOOLKIT_RELEASE_WORKFLOW_PREFIX) && hasInput(job, 'bump');
}
