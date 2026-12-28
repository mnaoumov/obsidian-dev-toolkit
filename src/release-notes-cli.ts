/**
 * @file
 *
 * The `write-release-notes` command: writes the `GitHub` release notes of a tag with {@link getReleaseNotes}, the
 * function `npm run release` takes them from. The `obsidian-plugin-release.yml` reusable workflow runs it, so a release
 * made in CI has the same notes as a local one, the `**Full Changelog**` compare link at the end included.
 */

import { classifyReleaseNotes } from '@mnaoumov/typescript-dev-toolkit/release-notes-quality';
import { getReleaseNotes } from '@mnaoumov/typescript-dev-toolkit/version';
import { writeFile } from 'node:fs/promises';
import process from 'node:process';

/**
 * Runs `write-release-notes <tag> <file>`.
 *
 * It refuses notes with nothing above the links, which is what a `CHANGELOG.md` without a section for the tag gives.
 *
 * @param commandArguments - The arguments after the command's name.
 * @returns A {@link Promise} that resolves to the exit code: `0` once the notes are written, `1` on any failure, which
 *   is printed to stderr.
 */
export async function runWriteReleaseNotesCli(commandArguments: readonly string[]): Promise<number> {
  try {
    const [tag, path] = commandArguments;
    if (!tag || !path) {
      throw new Error('Usage: write-release-notes <tag> <file>');
    }

    const notes = await getReleaseNotes(tag);
    const verdict = classifyReleaseNotes(notes);
    if (verdict === 'compare-link-only' || verdict === 'empty') {
      throw new Error(`CHANGELOG.md has no section for ${tag}, so the release would have no notes. Add a '## ${tag}' section describing the release.`);
    }

    await writeFile(path, `${notes}\n`);
    process.stdout.write(`Wrote the release notes of ${tag} to ${path}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}
