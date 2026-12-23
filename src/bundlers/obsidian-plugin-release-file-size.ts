/**
 * @file
 *
 * Fails a production build whose `main.js` or `styles.css` is larger than Obsidian Sync Standard can sync.
 *
 * Obsidian Sync's Standard plan syncs no file over 5 MB, so a plugin whose `main.js` passes it never reaches the other
 * devices of a user on that plan. The community directory's release scanner warns about it after the release is public
 * (`checkFileSize` in `obsidianmd/community-workers`' `src/worker/pluginRelease.ts`, `size > 5 * 1024 * 1024`, read
 * 2026-12-22); nothing before it did: `CodeScript Toolkit` 15.6.0 shipped a 6,908,200-byte `main.js` once the
 * production build kept identifier names, up from 4,853,643 bytes in 15.5.0. Every bundler adapter calls the check once
 * the output folder is complete, so the release, which builds first, stops before anything is tagged.
 */

import { join } from '@mnaoumov/typescript-lib/path';
import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';

import { ObsidianPluginRepoPaths } from '../obsidian-plugin-repo-paths.ts';

/**
 * The largest file Obsidian Sync Standard syncs, in bytes, as the community directory's release scanner counts it: 5 MB as 5 × 1024 × 1024.
 */
export const OBSIDIAN_SYNC_STANDARD_FILE_SIZE_LIMIT_IN_BYTES = 5_242_880;

/**
 * The part of the build context {@link assertReleaseFilesWithinSizeLimit} reads.
 */
export interface AssertReleaseFilesWithinSizeLimitParams {
  /**
   * The output folder, holding `styles.css` when the build wrote one.
   */
  readonly distFolder: string;

  /**
   * Whether this is a production build. A development build is never checked.
   */
  readonly isProductionBuild: boolean;

  /**
   * The absolute path of the emitted `main.js`.
   */
  readonly mainJsPath: string;

  /**
   * The largest release file allowed, in bytes, or `false` to skip the check.
   */
  readonly releaseFileSizeLimitInBytes: false | number;
}

const BYTES_IN_MEGABYTE = 1_048_576;
const MEGABYTE_FRACTION_DIGITS = 2;

/**
 * Asserts that the `main.js` and `styles.css` of a production build are no larger than the size limit.
 *
 * @param params - The {@link AssertReleaseFilesWithinSizeLimitParams}, which a build context satisfies.
 * @returns A {@link Promise} that resolves once the files are checked, or found not to need it.
 * @throws An {@link Error} naming every file over the limit, its size and the remedies.
 */
export async function assertReleaseFilesWithinSizeLimit(params: AssertReleaseFilesWithinSizeLimitParams): Promise<void> {
  const { distFolder, isProductionBuild, mainJsPath, releaseFileSizeLimitInBytes } = params;
  if (!isProductionBuild || releaseFileSizeLimitInBytes === false) {
    return;
  }

  const oversizedFiles: string[] = [];
  for (const filePath of [mainJsPath, join(distFolder, ObsidianPluginRepoPaths.StylesCss)]) {
    if (!existsSync(filePath)) {
      continue;
    }
    const { size } = await stat(filePath);
    if (size > releaseFileSizeLimitInBytes) {
      oversizedFiles.push(`- \`${filePath}\`: ${formatSize(size)}`);
    }
  }

  if (oversizedFiles.length === 0) {
    return;
  }

  throw new Error(
    `The production build wrote files larger than ${formatSize(releaseFileSizeLimitInBytes)}:\n`
      + `${oversizedFiles.join('\n')}\n\n`
      + 'Obsidian Sync Standard syncs no file over 5 MB, so users on that plan would never get this plugin on their other '
      + 'devices, and the community directory warns about the release. Make the bundle smaller: take the pre-minified '
      + 'build of a large dependency, replace it with a lighter one, or load it only where it is needed. As a last resort, '
      + 'turn on identifier minification in the bundler (`minifyIdentifiers: true` through `customizeEsbuildOptions` for '
      + '`esbuild`), which costs a longer Microsoft Defender scan at every Obsidian start. To ship the file anyway, pass '
      + '`releaseFileSizeLimitInBytes: false` to the builder.'
  );
}

function formatSize(sizeInBytes: number): string {
  return `${sizeInBytes.toLocaleString('en-US')} bytes (${(sizeInBytes / BYTES_IN_MEGABYTE).toFixed(MEGABYTE_FRACTION_DIGITS)} MB)`;
}
