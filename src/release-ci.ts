/**
 * @file
 *
 * Cuts a plugin release on CI from a developer's machine: starts the plugin's `release.yml` workflow in bump mode
 * (see the `bump` input of `obsidian-plugin-release.yml`), follows the run it started to the end, and on green closes
 * the issues the new release carries and sets the `GitHub` repository description from the tag's `manifest.json`.
 *
 * The workflow does not close issues itself, because that would put an `issues: write` token beside the plugin's
 * installed dependencies, so this half runs here, with the developer's own `gh` login. The description needs admin
 * rights no workflow token has, so it is set here too.
 *
 * Before anything is started, the installed toolkits are checked as the release preflight checks them, because the
 * workflow's own preflight runs only after its test suites.
 *
 * The run is found by its id, not by time: the workflow's dispatch runs are listed before the dispatch, and the first
 * run that was not in that list is the one this call started. So a clock that differs from `GitHub`'s does not matter.
 * The new tag is found the same way, as the one tag on `origin` that was not there before the run.
 */

import { exec } from '@mnaoumov/typescript-dev-toolkit/exec';
import { syncGitHubRepoDescription } from '@mnaoumov/typescript-dev-toolkit/github-repo-description';
import { closeReleasedIssues } from '@mnaoumov/typescript-dev-toolkit/released-issues';
import { sleep } from '@mnaoumov/typescript-lib/async';
import process from 'node:process';

/**
 * The exit codes of {@link releaseOnCi}.
 */
export const ReleaseOnCiExitCode = {
  /**
   * The release is published (or, in a dry run, the run is green).
   */
  Published: 0,
  /**
   * The run is red.
   */
  RunFailed: 1,
  /**
   * The run was not started because the release preflight would refuse the installed toolkits, or it could not be
   * started, found or read, or its new tag could not be told.
   */
  // eslint-disable-next-line no-magic-numbers -- An exit code, named by this object.
  RunUnreadable: 2
} as const;

/**
 * An exit code of {@link releaseOnCi}.
 */
export type ReleaseOnCiExitCode = typeof ReleaseOnCiExitCode[keyof typeof ReleaseOnCiExitCode];

/**
 * Params for {@link releaseOnCi}.
 */
export interface ReleaseOnCiParams {
  /**
   * The workflow's `bump` input: `major`, `minor`, `patch`, a pre-release type or an exact version.
   */
  readonly bump: string;

  /**
   * How long to wait for the started run to appear in the run list.
   *
   * @default `120_000`
   */
  readonly findRunTimeoutInMilliseconds?: number;

  /**
   * Whether to set the workflow's `dry-run` input, so the run stops after the release script's dry run and publishes
   * nothing. No issue is closed then.
   *
   * @default `false`
   */
  readonly isDryRun?: boolean;

  /**
   * Prints one line of progress.
   *
   * @default Writes the line to stdout.
   */
  readonly log?: (line: string) => void;

  /**
   * How long to wait between two reads of the run.
   *
   * @default `10_000`
   */
  readonly pollIntervalInMilliseconds?: number;

  /**
   * The branch to run the workflow from. The workflow releases the head of the default branch whatever this is.
   *
   * @default The repository's default branch.
   */
  readonly ref?: string;

  /**
   * The workflow file to start.
   *
   * @default `release.yml`
   */
  readonly workflow?: string;
}

/**
 * A result of {@link releaseOnCi}.
 */
export interface ReleaseOnCiResult {
  /**
   * The exit code.
   */
  readonly exitCode: ReleaseOnCiExitCode;

  /**
   * The jobs that failed, when the run is red.
   */
  readonly failedJobs: readonly string[];

  /**
   * One line saying how it ended.
   */
  readonly message: string;

  /**
   * The run's URL, once the run was found.
   */
  readonly runUrl?: string;

  /**
   * The new release tag, once it was told.
   */
  readonly tag?: string;
}

interface ManifestShape {
  readonly description?: unknown;
}

interface ReleaseOnCiContext {
  readonly bump: string;
  readonly findRunTimeoutInMilliseconds: number;
  readonly isDryRun: boolean;
  readonly log: (line: string) => void;
  readonly pollIntervalInMilliseconds: number;
  readonly ref: string | undefined;
  readonly workflow: string;
}

interface RunJob {
  readonly conclusion: null | string;
  readonly name: string;
  readonly status: string;
}

interface RunListEntry {
  readonly databaseId: number;
}

interface RunView {
  readonly conclusion: null | string;
  readonly jobs: readonly RunJob[];
  readonly status: string;
  readonly url: string;
}

const DEFAULT_FIND_RUN_TIMEOUT_IN_MILLISECONDS = 120_000;
const DEFAULT_POLL_INTERVAL_IN_MILLISECONDS = 10_000;
const DEFAULT_WORKFLOW = 'release.yml';
const FAILED_CONCLUSIONS = new Set(['action_required', 'cancelled', 'failure', 'startup_failure', 'timed_out']);
const MAX_CONSECUTIVE_READ_FAILURES = 3;
const RUN_LIST_LIMIT = 50;
const EXEC_OPTIONS = { isQuiet: true, shouldFailIfCalledFromOutsideRoot: false } as const;

/**
 * Ends {@link releaseOnCi} early with a result.
 */
class ReleaseOnCiStop extends Error {
  public readonly result: ReleaseOnCiResult;

  public constructor(result: ReleaseOnCiResult) {
    super(result.message);
    this.result = result;
  }
}

/**
 * Checks the installed toolkits, starts the release workflow in bump mode, follows the run and closes the released
 * issues on green, as described in the file overview.
 *
 * Each job's state is printed whenever it changes. A failure to close an issue is printed and does not change the
 * exit code, because the release is published by then and nothing about it can be undone.
 *
 * @param params - The {@link ReleaseOnCiParams}.
 * @returns A {@link Promise} that resolves to the {@link ReleaseOnCiResult}.
 */
export async function releaseOnCi(params: ReleaseOnCiParams): Promise<ReleaseOnCiResult> {
  const context: ReleaseOnCiContext = {
    bump: params.bump,
    findRunTimeoutInMilliseconds: params.findRunTimeoutInMilliseconds ?? DEFAULT_FIND_RUN_TIMEOUT_IN_MILLISECONDS,
    isDryRun: params.isDryRun ?? false,
    log: params.log ?? writeLine,
    pollIntervalInMilliseconds: params.pollIntervalInMilliseconds ?? DEFAULT_POLL_INTERVAL_IN_MILLISECONDS,
    ref: params.ref,
    workflow: params.workflow ?? DEFAULT_WORKFLOW
  };

  try {
    await assertToolkitsCurrent(context);
    const knownRunIds = await step('Could not read the state before the release', () => listRunIds(context));
    const tagsBefore = context.isDryRun ? [] : await step('Could not read the state before the release', listRemoteTags);
    await step(`Could not start ${context.workflow}`, () => dispatch(context));
    context.log(`Started ${context.workflow} with bump=${context.bump}${context.isDryRun ? ' (dry run)' : ''}.`);
    const runId = await findRun(context, knownRunIds);
    const run = await followRun(context, runId);
    return await finish(context, run, tagsBefore);
  } catch (error) {
    if (error instanceof ReleaseOnCiStop) {
      return error.result;
    }
    throw error;
  }
}

async function assertToolkitsCurrent(context: ReleaseOnCiContext): Promise<void> {
  // New in `@mnaoumov/typescript-dev-toolkit` 19.1.0, and the peer range admits older ones. A named import of it would
  // keep this module from loading there, so it is read from the module at run time.
  const releasePreflight: Partial<typeof import('@mnaoumov/typescript-dev-toolkit/release-preflight')> = await import('@mnaoumov/typescript-dev-toolkit/release-preflight');
  const { getToolingProblems } = releasePreflight;
  if (getToolingProblems === undefined) {
    context.log('The installed @mnaoumov/typescript-dev-toolkit cannot check the toolkits before the release, so only the run checks them.');
    return;
  }
  const problems = await step('Could not check the installed toolkits', getToolingProblems);
  if (problems.length === 0) {
    return;
  }
  const lines = problems.map((problem, index) => `${String(index + 1)}. ${problem.problem} Fix: ${problem.fix}`);
  throw unreadable(`Did not start ${context.workflow}: the release preflight would refuse the installed toolkits.\n${lines.join('\n')}`);
}

async function closeIssues(context: ReleaseOnCiContext, tag: string): Promise<void> {
  try {
    await exec(['git', 'fetch', 'origin', `refs/tags/${tag}:refs/tags/${tag}`], EXEC_OPTIONS);
    const unprocessed = await closeReleasedIssues({ newVersion: tag });
    if (unprocessed.length > 0) {
      context.log(`Could not process issue(s) ${unprocessed.map((issueNumber) => `#${String(issueNumber)}`).join(', ')}: close them by hand.`);
    }
  } catch (error) {
    context.log(`Released ${tag}, but the issues it carries were not closed: ${errorMessage(error)}`);
  }
}

async function dispatch(context: ReleaseOnCiContext): Promise<void> {
  const command = ['gh', 'workflow', 'run', context.workflow, '-f', `bump=${context.bump}`];
  if (context.isDryRun) {
    command.push('-f', 'dry-run=true');
  }
  if (context.ref !== undefined) {
    command.push('--ref', context.ref);
  }
  await exec(command, EXEC_OPTIONS);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function findRun(context: ReleaseOnCiContext, knownRunIds: readonly number[]): Promise<number> {
  for (let waited = 0;; waited += context.pollIntervalInMilliseconds) {
    const runIds = await step(`Could not list the runs of ${context.workflow}`, () => listRunIds(context));
    const newRunIds = runIds.filter((id) => !knownRunIds.includes(id));
    if (newRunIds.length > 0) {
      return Math.min(...newRunIds);
    }
    if (waited >= context.findRunTimeoutInMilliseconds) {
      throw unreadable(`The run of ${context.workflow} did not appear within ${String(context.findRunTimeoutInMilliseconds)} ms.`);
    }
    await sleep({ milliseconds: context.pollIntervalInMilliseconds });
  }
}

async function finish(context: ReleaseOnCiContext, run: RunView, tagsBefore: readonly string[]): Promise<ReleaseOnCiResult> {
  if (run.conclusion !== 'success') {
    const failedJobs = run.jobs.filter((job) => job.conclusion !== null && FAILED_CONCLUSIONS.has(job.conclusion)).map((job) => job.name);
    const what = failedJobs.length > 0 ? `failed job(s): ${failedJobs.join(', ')}` : `conclusion ${run.conclusion ?? 'unknown'}`;
    return { exitCode: ReleaseOnCiExitCode.RunFailed, failedJobs, message: `The release run is red, ${what}. ${run.url}`, runUrl: run.url };
  }

  if (context.isDryRun) {
    return {
      exitCode: ReleaseOnCiExitCode.Published,
      failedJobs: [],
      message: `The dry run is green; nothing was published. ${run.url}`,
      runUrl: run.url
    };
  }

  const tagsAfter = await step('The run is green, but the tags on origin could not be read', listRemoteTags, run.url);
  const newTags = tagsAfter.filter((tag) => !tagsBefore.includes(tag));
  const [tag] = newTags;
  if (tag === undefined || newTags.length > 1) {
    const what = newTags.length === 0 ? 'no new tag' : `several new tags (${newTags.join(', ')})`;
    throw unreadable(`The run is green, but ${what} appeared on origin, so no issue was closed.`, run.url);
  }

  await closeIssues(context, tag);
  await syncDescription(context, tag);
  return { exitCode: ReleaseOnCiExitCode.Published, failedJobs: [], message: `Released ${tag}. ${run.url}`, runUrl: run.url, tag };
}

async function followRun(context: ReleaseOnCiContext, runId: number): Promise<RunView> {
  const jobStates = new Map<string, string>();
  let consecutiveReadFailures = 0;
  let run: RunView | undefined;
  for (;;) {
    let view: RunView;
    try {
      view = await readRun(runId);
      consecutiveReadFailures = 0;
    } catch (error) {
      consecutiveReadFailures++;
      if (consecutiveReadFailures >= MAX_CONSECUTIVE_READ_FAILURES) {
        throw unreadable(`Could not read run ${String(runId)}: ${errorMessage(error)}`, run?.url);
      }
      await sleep({ milliseconds: context.pollIntervalInMilliseconds });
      continue;
    }
    if (run === undefined) {
      context.log(`Following ${view.url}`);
    }
    run = view;
    logJobStates(context, view, jobStates);
    if (view.status === 'completed') {
      return view;
    }
    await sleep({ milliseconds: context.pollIntervalInMilliseconds });
  }
}

async function listRemoteTags(): Promise<string[]> {
  const stdout = await exec(['git', 'ls-remote', '--tags', '--refs', 'origin'], EXEC_OPTIONS);
  return stdout.split('\n').map((line) => /\trefs\/tags\/(?<tag>\S+)/u.exec(line)?.groups?.['tag']).filter((tag) => tag !== undefined);
}

async function listRunIds(context: ReleaseOnCiContext): Promise<number[]> {
  const command = [
    'gh',
    'run',
    'list',
    '--workflow',
    context.workflow,
    '--event',
    'workflow_dispatch',
    '--limit',
    String(RUN_LIST_LIMIT),
    '--json',
    'databaseId'
  ];
  if (context.ref !== undefined) {
    command.push('--branch', context.ref);
  }
  const stdout = await exec(command, EXEC_OPTIONS);
  const entries = JSON.parse(stdout) as RunListEntry[];
  return entries.map((entry) => entry.databaseId);
}

function logJobStates(context: ReleaseOnCiContext, view: RunView, jobStates: Map<string, string>): void {
  for (const job of view.jobs) {
    const state = job.conclusion ? `${job.status}/${job.conclusion}` : job.status;
    if (jobStates.get(job.name) === state) {
      continue;
    }
    jobStates.set(job.name, state);
    context.log(`  ${job.name}: ${state}`);
  }
}

async function readRun(runId: number): Promise<RunView> {
  const stdout = await exec(['gh', 'run', 'view', String(runId), '--json', 'status,conclusion,jobs,url'], EXEC_OPTIONS);
  return JSON.parse(stdout) as RunView;
}

async function step<T>(failureMessage: string, function_: () => Promise<T>, runUrl?: string): Promise<T> {
  try {
    return await function_();
  } catch (error) {
    throw unreadable(`${failureMessage}: ${errorMessage(error)}`, runUrl);
  }
}

async function syncDescription(context: ReleaseOnCiContext, tag: string): Promise<void> {
  let manifest: null | Partial<ManifestShape>;
  try {
    manifest = JSON.parse(await exec(['git', 'show', `${tag}:manifest.json`], EXEC_OPTIONS)) as null | Partial<ManifestShape>;
  } catch (error) {
    context.log(`Released ${tag}, but its manifest.json could not be read, so the GitHub description was not checked: ${errorMessage(error)}`);
    return;
  }
  if (typeof manifest?.description === 'string') {
    await syncGitHubRepoDescription({ description: manifest.description, log: context.log });
  }
}

function unreadable(message: string, runUrl?: string): ReleaseOnCiStop {
  return new ReleaseOnCiStop({
    exitCode: ReleaseOnCiExitCode.RunUnreadable,
    failedJobs: [],
    message,
    ...(runUrl !== undefined && { runUrl })
  });
}

function writeLine(line: string): void {
  process.stdout.write(`${line}\n`);
}
