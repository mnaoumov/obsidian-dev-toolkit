/**
 * @file
 *
 * Holds a deprecated plugin's release to what a deprecated plugin may still ship. A plugin whose `manifest.json`
 * `description` starts with `Deprecated: ` keeps only the notice pointing at its successor, so a release that adds
 * a feature there is refused: `updateVersion` stops before the release when a first-parent commit since the last tag
 * is a `feat` commit. The trim that removes every feature is itself a breaking `feat` (`feat!:`, or a
 * `BREAKING CHANGE:` footer), and passes; so do `fix`, `chore` and every other type, which is how dependency and
 * security fixes that keep the notice building still ship.
 *
 * The commits read are the ones the generated changelog lists: the first-parent commits from the last tag reachable
 * from `HEAD` (every commit when there is none), so a merge commit counts by its own subject, as in the release notes.
 */

import { exec } from '@mnaoumov/typescript-dev-toolkit/exec';
import { getRootFolder } from '@mnaoumov/typescript-dev-toolkit/root';
import { join } from '@mnaoumov/typescript-lib/path';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { readFile } from 'node:fs/promises';

import type { PluginCheckFinding } from './plugin-release-checks.ts';

import { DEPRECATED_DESCRIPTION_PREFIX } from './linters/eslint-rules/deprecated-plugin-notice-only.ts';

/**
 * The rule id of the finding {@link validateDeprecatedPluginRelease} reports.
 */
export const DEPRECATED_PLUGIN_FEAT_RELEASE_RULE_ID = 'deprecated-plugin-feat-release';

const FEAT_HEADER_REGEXP = /^feat(?:\([^)]*\))?(?<breaking>!)?:/u;
const BREAKING_CHANGE_FOOTER_REGEXP = /^BREAKING[ -]CHANGE:/mu;
const MESSAGE_BODY_REGEXP = /\n[\s\S]*$/u;

/**
 * Options for {@link validateProjectDeprecatedPluginRelease}.
 */
export interface ValidateProjectDeprecatedPluginReleaseOptions {
  /**
   * Reads the full messages of the commits the release would carry. Defaults to the first-parent commits from the
   * last tag reachable from `HEAD`, read with `git`.
   *
   * @param rootFolder - The project root.
   * @returns A {@link Promise} that resolves to the commit messages, newest first.
   */
  readonly readUnreleasedCommitMessages?: (rootFolder: string) => Promise<string[]>;

  /**
   * The project root. Defaults to the root of the current working directory's project.
   */
  readonly rootFolder?: string;
}

/**
 * Tells whether a commit message adds a feature without being breaking: a `feat` or `feat(<scope>)` header with no
 * `!` and no `BREAKING CHANGE:` footer.
 *
 * @param commitMessage - The full commit message.
 * @returns `true` for a non-breaking `feat` commit.
 */
export function isNonBreakingFeatCommit(commitMessage: string): boolean {
  const match = FEAT_HEADER_REGEXP.exec(commitMessage);
  return match !== null && match.groups?.['breaking'] === undefined && !BREAKING_CHANGE_FOOTER_REGEXP.test(commitMessage);
}

/**
 * Reads the full messages of the first-parent commits from the last tag reachable from `HEAD`, or of every
 * first-parent commit when no tag is reachable.
 *
 * @param rootFolder - The repository folder.
 * @returns A {@link Promise} that resolves to the messages, newest first.
 */
export async function readUnreleasedCommitMessages(rootFolder: string): Promise<string[]> {
  const describeResult = await exec(['git', 'describe', '--tags', '--abbrev=0'], {
    cwd: rootFolder,
    isQuiet: true,
    shouldIgnoreExitCode: true,
    shouldIncludeDetails: true
  });
  const lastTag = describeResult.exitCode === 0 ? describeResult.stdout.trim() : '';
  const range = lastTag === '' ? 'HEAD' : `${lastTag}..HEAD`;
  const log = await exec(['git', 'log', range, '--first-parent', '--format=%B', '-z'], { cwd: rootFolder, isQuiet: true });
  return log.split('\0').map((message) => message.trim()).filter(Boolean);
}

/**
 * Validates the commits a release would carry against the plugin's deprecation.
 *
 * @param description - The `manifest.json` `description`, or `null` when there is none.
 * @param commitMessages - The full messages of the commits the release would carry.
 * @returns A `deprecated-plugin-feat-release` error naming every non-breaking `feat` commit when the description
 *   starts with `Deprecated: `, and nothing otherwise.
 */
export function validateDeprecatedPluginRelease(description: null | string, commitMessages: readonly string[]): PluginCheckFinding[] {
  if (!description?.startsWith(DEPRECATED_DESCRIPTION_PREFIX)) {
    return [];
  }

  const featHeaders = commitMessages.filter((message) => isNonBreakingFeatCommit(message)).map((message) => message.replace(MESSAGE_BODY_REGEXP, ''));
  if (featHeaders.length === 0) {
    return [];
  }

  return [{
    level: 'error',
    message: `manifest.json description starts with "${DEPRECATED_DESCRIPTION_PREFIX}", so this plugin keeps only the notice pointing at its successor and its releases add no feature, but the release would carry ${featHeaders.map((header) => `"${header}"`).join(', ')}. Release only fixes and maintenance here (the trim that removes every feature is a breaking "feat!:" and passes).`,
    ruleId: DEPRECATED_PLUGIN_FEAT_RELEASE_RULE_ID
  }];
}

/**
 * Checks the project's unreleased commits against its `manifest.json` deprecation.
 *
 * @param options - The {@link ValidateProjectDeprecatedPluginReleaseOptions}.
 * @returns A {@link Promise} that resolves to the findings of {@link validateDeprecatedPluginRelease}. A plugin that is
 *   not deprecated is answered without reading `git`.
 */
export async function validateProjectDeprecatedPluginRelease(
  options: ValidateProjectDeprecatedPluginReleaseOptions = {}
): Promise<PluginCheckFinding[]> {
  const rootFolder = options.rootFolder ?? ensureNonNullable(getRootFolder(), 'Could not find the project root');
  const description = await readManifestDescription(join(rootFolder, 'manifest.json'));
  if (!description?.startsWith(DEPRECATED_DESCRIPTION_PREFIX)) {
    return [];
  }

  const readCommits = options.readUnreleasedCommitMessages ?? readUnreleasedCommitMessages;
  return validateDeprecatedPluginRelease(description, await readCommits(rootFolder));
}

async function readManifestDescription(manifestPath: string): Promise<null | string> {
  let manifest: unknown;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf-8'));
  } catch {
    return null;
  }
  if (typeof manifest !== 'object' || manifest === null) {
    return null;
  }
  const description = (manifest as Record<string, unknown>)['description'];
  return typeof description === 'string' ? description : null;
}
