/**
 * @file
 *
 * Runs a plugin's desktop performance suites before a local release, and refuses the release when they fail.
 *
 * A plugin keeps a speed budget as `*.desktop-performance.integration.test.ts` suites in the
 * `integration-tests:desktop-performance` project, reached through its `test:integration:desktop:performance` script.
 * No aggregate runs that project (see `ObsidianPluginVitestConfigContext.desktopPerformance`), so a budget line a
 * change exceeded was only seen by the weekly sweep, after the release. `updateVersion` therefore runs the script once
 * the gate has built the plugin and before the release commit and tag.
 *
 * It needs a desktop Obsidian, which a CI runner has not, so it is skipped with a line naming why on CI, where no
 * desktop Obsidian is found, where the plugin has no such script, and where it has no such suite. A skip never fails
 * the release.
 */

import { exec } from '@mnaoumov/typescript-dev-toolkit/exec';
import { readPackageJson } from '@mnaoumov/typescript-dev-toolkit/npm';
import { resolvePathFromRootSafe } from '@mnaoumov/typescript-dev-toolkit/root';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import process from 'node:process';

import { resolveObsidianExecutable } from './obsidian-debug-launcher.ts';
import { DESKTOP_PERFORMANCE_TEST_FILE_SUFFIX } from './test-runners/performance-eval-cap.ts';

/**
 * The `package.json` script that runs the `integration-tests:desktop-performance` project.
 */
export const DESKTOP_PERFORMANCE_SCRIPT_NAME = 'test:integration:desktop:performance';

/**
 * The decision to run the desktop performance suites.
 */
export interface DesktopPerformanceRunDecision {
  /**
   * The discriminant.
   */
  readonly kind: 'run';
}

/**
 * The facts {@link planDesktopPerformanceRun} decides from.
 */
export interface DesktopPerformanceRunFacts {
  /**
   * The environment variables of the release process.
   */
  readonly env: Readonly<Record<string, string | undefined>>;

  /**
   * Whether the plugin's `package.json` defines {@link DESKTOP_PERFORMANCE_SCRIPT_NAME}.
   */
  readonly hasScript: boolean;

  /**
   * Whether `src/` holds at least one `*.desktop-performance.integration.test.ts` file.
   */
  readonly hasSuites: boolean;

  /**
   * The desktop Obsidian executable, or `null` when none is installed.
   */
  readonly obsidianExecutablePath: null | string;
}

/**
 * What {@link planDesktopPerformanceRun} decided: run the script, or skip it for the reason given.
 */
export type DesktopPerformanceRunPlan = DesktopPerformanceRunDecision | DesktopPerformanceSkipDecision;

/**
 * The decision to skip the desktop performance suites.
 */
export interface DesktopPerformanceSkipDecision {
  /**
   * The discriminant.
   */
  readonly kind: 'skip';

  /**
   * Why the suites are not run, as the line the release prints.
   */
  readonly reason: string;
}

/**
 * Whether the environment is a CI runner: `GITHUB_ACTIONS=true`, or a `CI` variable set to anything but empty, `0` or
 * `false`.
 *
 * @param env - The environment variables.
 * @returns `true` on a CI runner.
 */
export function isCiEnvironment(env: Readonly<Record<string, string | undefined>>): boolean {
  if (env['GITHUB_ACTIONS'] === 'true') {
    return true;
  }

  const ci = env['CI']?.toLowerCase();
  return ci !== undefined && ci !== '' && ci !== '0' && ci !== 'false';
}

/**
 * Decides whether the release runs the desktop performance suites. The checks run cheapest first, so a CI release
 * never looks for an Obsidian.
 *
 * @param facts - The {@link DesktopPerformanceRunFacts}.
 * @returns The {@link DesktopPerformanceRunPlan}.
 */
export function planDesktopPerformanceRun(facts: DesktopPerformanceRunFacts): DesktopPerformanceRunPlan {
  if (isCiEnvironment(facts.env)) {
    return { kind: 'skip', reason: 'Skipping the desktop performance suites: running on CI, which has no desktop Obsidian.' };
  }

  if (!facts.hasScript) {
    return { kind: 'skip', reason: `Skipping the desktop performance suites: package.json has no \`${DESKTOP_PERFORMANCE_SCRIPT_NAME}\` script.` };
  }

  if (!facts.hasSuites) {
    return { kind: 'skip', reason: `Skipping the desktop performance suites: src/ has no \`*${DESKTOP_PERFORMANCE_TEST_FILE_SUFFIX}\` file.` };
  }

  if (facts.obsidianExecutablePath === null) {
    return { kind: 'skip', reason: 'Skipping the desktop performance suites: no desktop Obsidian was found on this machine.' };
  }

  return { kind: 'run' };
}

/**
 * Runs the plugin's desktop performance suites when {@link planDesktopPerformanceRun} says so, printing the skip line
 * otherwise.
 *
 * @returns A {@link Promise} that resolves when the suites passed or were skipped.
 * @throws If the suites ran and failed.
 */
export async function runDesktopPerformanceBeforeRelease(): Promise<void> {
  const plan = await planProjectDesktopPerformanceRun();
  if (plan.kind === 'skip') {
    process.stdout.write(`${plan.reason}\n`);
    return;
  }

  process.stdout.write(`Running the desktop performance suites (\`npm run ${DESKTOP_PERFORMANCE_SCRIPT_NAME}\`) before the release.\n`);
  try {
    await exec(['npm', 'run', DESKTOP_PERFORMANCE_SCRIPT_NAME]);
  } catch (error) {
    throw new Error(
      'The desktop performance suites failed before the release. Fix the budget they report, or pass --no-performance-tests to release anyway.',
      { cause: error }
    );
  }
}

async function findObsidianExecutable(): Promise<null | string> {
  try {
    return await resolveObsidianExecutable();
  } catch {
    return null;
  }
}

async function hasDesktopPerformanceSuites(): Promise<boolean> {
  const sourceFolder = resolvePathFromRootSafe({ path: 'src' });
  if (!existsSync(sourceFolder)) {
    return false;
  }
  const entries = await readdir(sourceFolder, { recursive: true });
  return entries.some((entry) => entry.endsWith(DESKTOP_PERFORMANCE_TEST_FILE_SUFFIX));
}

async function planProjectDesktopPerformanceRun(): Promise<DesktopPerformanceRunPlan> {
  const env = process.env;
  if (isCiEnvironment(env)) {
    return planDesktopPerformanceRun({ env, hasScript: false, hasSuites: false, obsidianExecutablePath: null });
  }

  const packageJson = await readPackageJson();
  const hasScript = packageJson.scripts?.[DESKTOP_PERFORMANCE_SCRIPT_NAME] !== undefined;
  const hasSuites = hasScript && await hasDesktopPerformanceSuites();
  const obsidianExecutablePath = hasSuites ? await findObsidianExecutable() : null;
  return planDesktopPerformanceRun({ env, hasScript, hasSuites, obsidianExecutablePath });
}
