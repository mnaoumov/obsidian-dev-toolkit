/**
 * @file
 *
 * markdownlint rule: `plugin-readme-description`.
 *
 * The repository-root `README.md` of an Obsidian plugin (a project with a `manifest.json` and a `src/main.ts`) opens
 * with a one-line description under the H1 and its badge line, and that line must say what `manifest.json`
 * `description` says: the manifest is the source, since the community directory and Obsidian's plugin browser show
 * it. They are compared after reducing the README line to plain text (`normalizeMarkdownDescription`), so code spans
 * around plugin and tool names, emphasis and links stay allowed.
 *
 * Every other Markdown file, the `README.md` of a project that is not a plugin, and a plugin whose `manifest.json`
 * has no string `description` (left to `obsidianmd/validate-manifest`) are left alone. A published package's README
 * lead is free prose and is not compared.
 *
 * Nothing is fixable: the README line may need code spans the manifest text does not carry, so the fix is prose.
 */

import type { Rule } from 'markdownlint';

import { readFileSync } from 'node:fs';
import {
  join,
  resolve
} from 'node:path';
import process from 'node:process';

import {
  findReadmeDescriptionLine,
  isPluginRoot,
  normalizeMarkdownDescription
} from '../plugin-description.ts';

/**
 * The rule's name, as it is spelled in a `markdownlint-cli2` configuration.
 */
export const PLUGIN_README_DESCRIPTION_RULE_NAME = 'plugin-readme-description';

interface ManifestShape {
  readonly description?: unknown;
}

/**
 * A markdownlint rule checking that a plugin's README one-line description equals its `manifest.json` `description`.
 */
export const pluginReadmeDescriptionRule: Rule = {
  description: 'Plugin README one-line description differs from manifest.json description',
  function: (params, onError) => {
    const root = process.cwd();
    if (resolve(root, params.name) !== resolve(root, 'README.md') || !isPluginRoot(root)) {
      return;
    }

    const manifestDescription = readManifestDescription(root);
    if (manifestDescription === null) {
      return;
    }

    const line = findReadmeDescriptionLine(params.lines);
    if (line === null) {
      onError({
        detail: `No one-line description under the H1; add one equal to manifest.json "description": "${manifestDescription}"`,
        lineNumber: 1
      });
      return;
    }

    const readmeDescription = normalizeMarkdownDescription(line.text);
    if (readmeDescription === normalizeMarkdownDescription(manifestDescription)) {
      return;
    }

    onError({
      detail: `README: "${readmeDescription}"; manifest.json "description": "${manifestDescription}". Make them say the same.`,
      lineNumber: line.index + 1
    });
  },
  names: [PLUGIN_README_DESCRIPTION_RULE_NAME],
  parser: 'none',
  tags: ['readme']
};

// Called only for a plugin root, so `manifest.json` is there.
function readManifestDescription(root: string): null | string {
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf-8')) as null | Partial<ManifestShape>;
  return typeof manifest?.description === 'string' ? manifest.description : null;
}
