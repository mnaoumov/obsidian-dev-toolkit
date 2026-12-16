/**
 * @file
 *
 * Warns when a plugin's call to this package's `obsidian-plugin-release.yml` cannot start the documentation site build.
 * The release workflow publishes the release with `GITHUB_TOKEN`, and `GitHub` starts no workflow from an event that
 * token raises, so a `build-pages.yml` triggered by a published release never runs for a release cut on CI. The
 * workflow's `pages` job therefore dispatches the Pages workflow itself, which needs `actions: write` from the caller;
 * without it the job only warns, and the site keeps showing the previous release.
 */

import { getRootFolder } from '@mnaoumov/typescript-dev-toolkit/root';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { parse } from 'yaml';

import type { PluginCheckFinding } from './plugin-release-checks.ts';
import type { WorkflowFile } from './workflow-pins.ts';

import {
  readWorkflowFiles,
  TOOLKIT_REPOSITORY,
  WORKFLOWS_FOLDER
} from './workflow-pins.ts';

/**
 * Options for {@link validateProjectReleasePagesPermission}.
 */
export interface ValidateProjectReleasePagesPermissionOptions {
  /**
   * The project root. Defaults to the root of the current working directory's project.
   */
  readonly rootFolder?: string;
}

/**
 * The `pages-workflow` input's default in `obsidian-plugin-release.yml`.
 */
export const DEFAULT_PAGES_WORKFLOW = 'build-pages.yml';

const RELEASE_WORKFLOW_USES_PREFIX = `${TOOLKIT_REPOSITORY}/${WORKFLOWS_FOLDER}/obsidian-plugin-release.yml@`;
const RULE_ID = 'release-pages-permission';

/**
 * Checks the workflows of a plugin with {@link validateReleasePagesPermission}, reading `.github/workflows`.
 *
 * @param options - The {@link ValidateProjectReleasePagesPermissionOptions}.
 * @returns A {@link Promise} that resolves to the findings.
 */
export async function validateProjectReleasePagesPermission(
  options: ValidateProjectReleasePagesPermissionOptions = {}
): Promise<PluginCheckFinding[]> {
  const rootFolder = options.rootFolder ?? ensureNonNullable(getRootFolder(), 'Could not find the project root');
  return validateReleasePagesPermission(await readWorkflowFiles(rootFolder));
}

/**
 * Warns for each job calling `obsidian-plugin-release.yml` whose permissions (its own, else the workflow's) do not grant
 * `actions: write`, when the repository holds the Pages workflow that job would start (`pages-workflow`, by default
 * {@link DEFAULT_PAGES_WORKFLOW}). A job that sets `pages-workflow` to an empty string is not checked, and neither is a
 * file that does not parse.
 *
 * @param files - The workflow files, from {@link readWorkflowFiles}.
 * @returns The findings, one warning per such job.
 */
export function validateReleasePagesPermission(files: readonly WorkflowFile[]): PluginCheckFinding[] {
  const workflowNames = new Set(files.map((file) => file.path.slice(WORKFLOWS_FOLDER.length + 1)));
  const findings: PluginCheckFinding[] = [];
  for (const file of files) {
    let workflow: unknown;
    try {
      workflow = parse(file.text);
    } catch {
      continue;
    }

    const workflowRecord = readRecord(workflow);
    for (const [jobName, job] of Object.entries(readRecord(workflowRecord?.['jobs']) ?? {})) {
      const jobRecord = readRecord(job);
      const uses = jobRecord?.['uses'];
      if (typeof uses !== 'string' || !uses.startsWith(RELEASE_WORKFLOW_USES_PREFIX)) {
        continue;
      }

      const pagesWorkflowInput = readRecord(jobRecord?.['with'])?.['pages-workflow'];
      const pagesWorkflow = typeof pagesWorkflowInput === 'string' ? pagesWorkflowInput : DEFAULT_PAGES_WORKFLOW;
      if (pagesWorkflow === '' || !workflowNames.has(pagesWorkflow)) {
        continue;
      }

      const permissions = jobRecord?.['permissions'] ?? workflowRecord?.['permissions'];
      if (permissions === 'write-all' || readRecord(permissions)?.['actions'] === 'write') {
        continue;
      }

      findings.push({
        level: 'warning',
        message: `${file.path}:${String(findLine(file.text, uses))} (job ${jobName}) calls obsidian-plugin-release.yml without granting \`actions: write\`, so its \`pages\` job cannot start ${pagesWorkflow} after a release, and the documentation site keeps showing the previous release. Add \`actions: write\` to the permissions of the workflow or of that job.`,
        ruleId: RULE_ID
      });
    }
  }
  return findings;
}

function findLine(text: string, uses: string): number {
  const index = text.split('\n').findIndex((line) => line.includes(uses));
  return index + 1;
}

function readRecord(value: unknown): null | Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Readonly<Record<string, unknown>> : null;
}
