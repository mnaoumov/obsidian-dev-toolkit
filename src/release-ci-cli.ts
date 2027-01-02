/**
 * @file
 *
 * The `release:ci` command: `release:ci <bump> [--dry-run] [--ref <branch>] [--workflow <file>]` runs
 * {@link releaseOnCi} and prints how it ended.
 */

import process from 'node:process';
import { parseArgs } from 'node:util';

import type { ReleaseOnCiParams } from './release-ci.ts';

import {
  releaseOnCi,
  ReleaseOnCiExitCode
} from './release-ci.ts';

const USAGE = 'Usage: release:ci <major|minor|patch|premajor|preminor|prepatch|prerelease|x.y.z> [--dry-run] [--ref <branch>] [--workflow <file>]';

/**
 * Runs `release:ci`.
 *
 * @param $arguments - The arguments, without the node and script paths.
 * @returns A {@link Promise} that resolves to the exit code: `0` when the release is published (a dry run: when the
 *   run is green), `1` when the run is red, `2` when the arguments are wrong, an installed toolkit is outdated or the
 *   run could not be started, found or read.
 */
export async function runReleaseCiCli($arguments: string[]): Promise<ReleaseOnCiExitCode> {
  let params: ReleaseOnCiParams;
  try {
    params = parseReleaseCiArguments($arguments);
  } catch (error) {
    // `parseArgs` and `parseReleaseCiArguments` throw only `Error`s, whose `String()` is `<name>: <message>`.
    process.stderr.write(`${String(error)}\n${USAGE}\n`);
    return ReleaseOnCiExitCode.RunUnreadable;
  }

  const result = await releaseOnCi(params);
  (result.exitCode === ReleaseOnCiExitCode.Published ? process.stdout : process.stderr).write(`${result.message}\n`);
  return result.exitCode;
}

function parseReleaseCiArguments($arguments: string[]): ReleaseOnCiParams {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    // eslint-disable-next-line unicorn/name-replacements -- `args` is the option name Node's `parseArgs` reads.
    args: $arguments,
    options: {
      'dry-run': { type: 'boolean' },
      'ref': { type: 'string' },
      'workflow': { type: 'string' }
    }
  });
  const [bump] = positionals;
  if (bump === undefined || positionals.length > 1) {
    throw new Error('Expected exactly one bump.');
  }
  return {
    bump,
    isDryRun: values['dry-run'] === true,
    ...(values.ref !== undefined && { ref: values.ref }),
    ...(values.workflow !== undefined && { workflow: values.workflow })
  };
}
