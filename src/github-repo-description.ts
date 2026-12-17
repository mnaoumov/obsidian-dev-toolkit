/**
 * @file
 *
 * Sets the `GitHub` repository description from a plugin's `manifest.json` `description` after a release, so a
 * renamed or reworded plugin cannot leave `GitHub` behind. `updateVersion` calls it once the release is published,
 * and `release:ci` once the release run is green.
 *
 * It runs with the developer's own `gh` login, because editing a repository's settings needs admin rights a workflow
 * token lacks. A failure is a warning naming the `gh repo edit` line that fixes it, never a failed release: the
 * release is public by then.
 */

import { exec } from '@mnaoumov/typescript-dev-toolkit/exec';
import process from 'node:process';

/**
 * How {@link syncGitHubRepoDescription} ended.
 */
export type GitHubRepoDescriptionSyncResult = 'failed' | 'unchanged' | 'updated';

/**
 * Params for {@link syncGitHubRepoDescription}.
 */
export interface SyncGitHubRepoDescriptionParams {
  /**
   * The description `GitHub` should show: the plugin's `manifest.json` `description`.
   */
  readonly description: string;

  /**
   * Prints one line of progress or a warning.
   *
   * @default Writes the line to stderr.
   */
  readonly log?: (line: string) => void;
}

const EXEC_OPTIONS = { isQuiet: true, shouldFailIfCalledFromOutsideRoot: false } as const;

/**
 * Sets the `GitHub` repository description of the current checkout to `description`, unless it already says that.
 * Never throws: a failure is logged with the command that fixes it.
 *
 * @param params - The {@link SyncGitHubRepoDescriptionParams}.
 * @returns A {@link Promise} that resolves to how it ended.
 */
export async function syncGitHubRepoDescription(params: SyncGitHubRepoDescriptionParams): Promise<GitHubRepoDescriptionSyncResult> {
  const log = params.log ?? writeWarning;
  const description = params.description.trim();
  try {
    const current = await exec(['gh', 'repo', 'view', '--json', 'description', '--jq', '.description'], EXEC_OPTIONS);
    if (current.trim() === description) {
      return 'unchanged';
    }
    await exec(['gh', 'repo', 'edit', '--description', description], EXEC_OPTIONS);
    log(`Set the GitHub repository description to "${description}".`);
    return 'updated';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log(`Could not set the GitHub repository description: ${message}. Set it with: gh repo edit --description ${JSON.stringify(description)}`);
    return 'failed';
  }
}

function writeWarning(line: string): void {
  process.stderr.write(`${line}\n`);
}
