/**
 * @file
 *
 * markdownlint rule: `plugin-readme-shape`.
 *
 * Checks the repository-root `README.md` of an Obsidian plugin (a project with a `manifest.json` and a `src/main.ts`)
 * against the four-audience README skeleton and the demo-film markup, through `readme-skeleton.ts`:
 *
 * - the skeleton (the fold, the section order, the quick start, the feature tour and the Documentation list); a README
 *   with no `## Quick start` section is reported as not in the four-audience shape at all;
 * - the rebranding notice of a renamed plugin, whose `manifest.json` name no longer matches its id: the "formerly known
 *   as" line under the description and the `## Rebranding` section;
 * - the demo films whenever a line names `images/films/<name>.gif`: the exact film markup, an alt text that says what
 *   happens, and the GIF, MP4 and PNG poster present in `images/films/`, the GIF at most 2048 KB.
 *
 * Every other Markdown file, and the `README.md` of a project that is not a plugin, is left alone. The plugin id comes
 * from `manifest.json`, and the `<owner>/<repo>` slug from the rule's `repo` option, else `package.json`
 * `repository`, else the `origin` URL in `.git/config`. A plugin exempt from the Documentation list's debugging entry
 * sets `requiresDebuggingEntry: false`, a plugin with no docs site at `https://mnaoumov.dev/<repo name>/` sets
 * `hasDocsSite: false`, and a deprecated plugin whose README only points to its successor sets
 * `requiresSkeleton: false`, which leaves the skeleton unchecked.
 *
 * Nothing is fixable: each finding needs prose the rule cannot write.
 */

import type {
  Rule,
  RuleOnError
} from 'markdownlint';

import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync
} from 'node:fs';
import {
  join,
  resolve
} from 'node:path';
import process from 'node:process';

import {
  isMigratedReadme,
  judgeDemoFilms,
  judgeReadmeSkeleton
} from '../readme-skeleton.ts';

/**
 * The rule's name, as it is spelled in a `markdownlint-cli2` configuration.
 */
export const PLUGIN_README_SHAPE_RULE_NAME = 'plugin-readme-shape';

/**
 * Options of the `plugin-readme-shape` rule.
 */
export interface PluginReadmeShapeRuleOptions {
  /**
   * Whether the plugin has a docs site at `https://mnaoumov.dev/<repo name>/`. Default `true`. A plugin without one
   * (a template whose documentation is its demo vault on `GitHub`) sets it to `false`: the Documentation list then
   * need not link the site, and the Quick start may offer the demo vault online through any absolute https link into
   * the repository's `demo-vault/` folder.
   */
  readonly hasDocsSite?: boolean;

  /**
   * The `<owner>/<repo>` slug, when neither `package.json` `repository` nor the `origin` remote names it.
   */
  readonly repo?: string;

  /**
   * Whether the Documentation list must carry the debugging entry. Default `true`.
   */
  readonly requiresDebuggingEntry?: boolean;

  /**
   * Whether the README must be in the four-audience skeleton. Default `true`. A deprecated plugin whose README only
   * points to its successor sets it to `false`.
   */
  readonly requiresSkeleton?: boolean;
}

interface ManifestShape {
  readonly id?: unknown;
  readonly name?: unknown;
}

interface PackageJsonShape {
  readonly repository?: RepositoryShape | string;
}

interface RepositoryShape {
  readonly url?: unknown;
}

const GITHUB_SLUG_REGEXP = /github\.com[:/](?<slug>[^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/u;

/**
 * A markdownlint rule checking a plugin's `README.md` against the four-audience skeleton and the demo-film markup.
 */
export const pluginReadmeShapeRule: Rule = {
  description: 'Plugin README does not follow the four-audience skeleton or the demo-film markup',
  function: (params, onError) => {
    const root = process.cwd();
    if (resolve(root, params.name) !== resolve(root, 'README.md')) {
      return;
    }
    const manifest = readJson<ManifestShape>(join(root, 'manifest.json'));
    if (typeof manifest?.id !== 'string' || !existsSync(join(root, 'src', 'main.ts'))) {
      return;
    }

    // The markdownlint engine hands an enabled rule its configuration object, or an empty one when the rule is merely `true`.
    const options = params.config as PluginReadmeShapeRuleOptions;
    const readme = params.lines.join('\n');
    const hasFilm = params.lines.some((line) => line.includes('images/films/'));
    const requiresSkeleton = options.requiresSkeleton ?? true;
    if (!requiresSkeleton && !hasFilm) {
      return;
    }

    const repo = options.repo ?? readRepoSlug(root);
    if (repo === null) {
      onError({
        detail: 'Cannot tell the <owner>/<repo> slug: set package.json "repository", or the rule\'s "repo" option',
        lineNumber: 1
      });
      return;
    }

    if (requiresSkeleton && !isMigratedReadme(readme)) {
      onError({
        detail: 'No ## Quick start section: the README is not in the four-audience skeleton',
        lineNumber: 1
      });
    } else if (requiresSkeleton) {
      const quickStartLine = params.lines.findIndex((line) => /^##\s+Quick start\s*$/u.test(line)) + 1;
      const skeletonFindings = judgeReadmeSkeleton(readme, {
        hasDocsSite: options.hasDocsSite ?? true,
        pluginId: manifest.id,
        pluginName: typeof manifest.name === 'string' ? manifest.name : undefined,
        repo,
        requiresDebuggingEntry: options.requiresDebuggingEntry ?? true
      });
      reportAll(onError, skeletonFindings, quickStartLine);
    }

    // Judged line by line, so each finding lands on the line naming its film; the files of a film named on two lines
    // are reported once, at the first.
    const filmFiles = readFilmFiles(root);
    const reportedFileFindings = new Set<string>();
    for (const [index, line] of params.lines.entries()) {
      const findings = judgeDemoFilms(line, repo, filmFiles).filter((finding) => !reportedFileFindings.has(finding));
      for (const finding of findings) {
        if (finding.startsWith('images/films/')) {
          reportedFileFindings.add(finding);
        }
      }
      reportAll(onError, findings, index + 1);
    }
  },
  names: [PLUGIN_README_SHAPE_RULE_NAME],
  parser: 'none',
  tags: ['readme']
};

function readFilmFiles(root: string): null | ReadonlyMap<string, number> {
  const folder = join(root, 'images', 'films');
  return existsSync(folder) ? new Map(readdirSync(folder).map((name) => [name, statSync(join(folder, name)).size] as const)) : null;
}

function readJson<T>(path: string): null | Partial<T> {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf-8')) as Partial<T> : null;
}

function readRepoSlug(root: string): null | string {
  const packageJson = readJson<PackageJsonShape>(join(root, 'package.json'));
  const repository = packageJson?.repository;
  const repositoryUrl = typeof repository === 'string' ? repository : repository?.url;
  if (typeof repositoryUrl === 'string') {
    const shorthand = /^(?:github:)?(?<slug>[\w.-]+\/[\w.-]+)$/u.exec(repositoryUrl)?.groups?.['slug'];
    const slug = shorthand ?? GITHUB_SLUG_REGEXP.exec(repositoryUrl)?.groups?.['slug'];
    if (slug !== undefined) {
      return slug;
    }
  }

  const gitConfigPath = join(root, '.git', 'config');
  if (!existsSync(gitConfigPath)) {
    return null;
  }
  const origin = /\[remote "origin"\][^[]*?\burl\s*=\s*(?<url>\S+)/u.exec(readFileSync(gitConfigPath, 'utf-8'))?.groups?.['url'];
  return origin === undefined ? null : GITHUB_SLUG_REGEXP.exec(origin)?.groups?.['slug'] ?? null;
}

function reportAll(onError: RuleOnError, findings: readonly string[], lineNumber: number): void {
  for (const finding of findings) {
    onError({ detail: finding, lineNumber });
  }
}
