/**
 * @file
 *
 * The `docs:build` and `docs:dev` commands of a plugin's documentation site, built from its demo vault.
 *
 * A library's site documents its API, generated from `src/`. A plugin's `src/` is not an API anyone imports, so its
 * site is its demo vault instead: {@link buildPluginDocsSite} generates the pages from the vault
 * (`demo-vault-docs.ts`), then runs the same Open Graph cards, `astro build` and link check the library sites run.
 * The site's `astro.config.ts` is the same one-line `defineDocsSiteConfig` call a library's is.
 */

import type { DocsSiteConfig } from '@mnaoumov/typescript-dev-toolkit/docs-site/docs-site-config';

import { assertDocsLinksResolve } from '@mnaoumov/typescript-dev-toolkit/docs-site/docs-links';
import { getDocsSiteAssetsDirectory } from '@mnaoumov/typescript-dev-toolkit/docs-site/docs-site-assets';
import { resolveDocsSiteConfig } from '@mnaoumov/typescript-dev-toolkit/docs-site/docs-site-config';
import { syncRepoHomepage } from '@mnaoumov/typescript-dev-toolkit/docs-site/repo-homepage';
import { execFromRoot } from '@mnaoumov/typescript-dev-toolkit/root';
import {
  dirname,
  join,
  toPosixPath
} from '@mnaoumov/typescript-lib/path';
import {
  mkdir,
  writeFile
} from 'node:fs/promises';
import process from 'node:process';

import type { CodeBlockLanguages } from './demo-vault-docs-markdown.ts';
import type { GenerateDemoVaultDocsResult } from './demo-vault-docs.ts';

import { generateDemoVaultDocs } from './demo-vault-docs.ts';

/**
 * Describes a plugin's documentation site. Every path is relative to {@link DocsSiteConfig.rootDirectory}.
 */
export interface PluginDocsSiteConfig extends DocsSiteConfig {
  /**
   * The language each fenced code block language of the demo vault is highlighted as on the site. The site's
   * highlighter does not know a plugin's own block languages, so it renders them as plain text and warns once per
   * block; map each to the language its content is written in, e.g.
   * `{ 'advanced-metadata-cache': 'yaml', 'ad-*': 'md' }`. A key ending in `*` matches every language starting with the
   * rest of it. A language not listed is kept as written.
   */
  readonly codeBlockLanguages?: CodeBlockLanguages;

  /**
   * The vault-root note explaining how to open the vault, which every try-me page links to.
   *
   * @default 'README.md'
   */
  readonly openVaultNote?: string;

  /**
   * The vault-root note that becomes the site's index page.
   *
   * @default '00 Start.md'
   */
  readonly startNote?: string;

  /**
   * The demo vault's folder.
   *
   * @default 'demo-vault'
   */
  readonly vaultDirectory?: string;
}

/**
 * Builds the site: generates the pages from the demo vault and the Open Graph cards, runs `astro build`, then checks
 * every link of the output. With {@link DocsSiteConfig.repoHomepage} on, it then checks the repository's GitHub
 * homepage against the site's URL.
 *
 * @param config - The site's configuration.
 */
export async function buildPluginDocsSite(config: PluginDocsSiteConfig): Promise<void> {
  const resolved = resolveDocsSiteConfig(config);
  await generatePluginDocsSiteContent(config);
  // The cards are drawn with `satori` and `@resvg/resvg-js`, optional peers of `@mnaoumov/typescript-dev-toolkit`, so
  // they load only when a site is built: this module sits on the barrels every plugin loads.
  const { generateOgImages } = await import('@mnaoumov/typescript-dev-toolkit/docs-site/og-images');
  await generateOgImages({
    brandText: resolved.packageName,
    contentDocsDirectory: resolved.contentDocsDirectory,
    faviconPath: resolved.faviconPath,
    fontsDirectory: join(getDocsSiteAssetsDirectory(), 'fonts'),
    outputDirectory: resolved.ogOutputDirectory
  });
  await execFromRoot(['astro', 'build'], { cwd: resolved.rootDirectory });
  await assertDocsLinksResolve({ outputDirectory: resolved.distDirectory, siteBaseUrl: resolved.siteBaseUrl });
  if (resolved.repoHomepage !== 'off') {
    await syncRepoHomepage({ homepageUrl: resolved.siteBaseUrl, mode: resolved.repoHomepage, owner: resolved.owner, repo: resolved.repo });
  }
}

/**
 * Generates the pages from the demo vault, then serves the site with `astro dev` until it is stopped. A note edited
 * while it runs is picked up by running the command again.
 *
 * @param config - The site's configuration.
 * @param astroArguments - The arguments appended to `astro dev`. Defaults to the script's own command-line arguments.
 */
export async function devPluginDocsSite(config: PluginDocsSiteConfig, astroArguments: readonly string[] = getScriptArguments()): Promise<void> {
  const resolved = resolveDocsSiteConfig(config);
  await generatePluginDocsSiteContent(config);
  // `ASTRO_DEV_BACKGROUND` forces Astro's foreground dev server, as `devDocsSite` does.
  await execFromRoot(['astro', 'dev', ...astroArguments], {
    cwd: resolved.rootDirectory,
    env: { ASTRO_DEV_BACKGROUND: '1' },
    isInteractive: true
  });
}

/**
 * Generates the site's pages from the demo vault, and writes an empty API sidebar, since a plugin site has no API
 * reference.
 *
 * @param config - The site's configuration.
 * @returns What was generated.
 */
export async function generatePluginDocsSiteContent(config: PluginDocsSiteConfig): Promise<GenerateDemoVaultDocsResult> {
  const resolved = resolveDocsSiteConfig(config);
  // The resolved paths come from `node:path`, so on Windows they hold backslashes, which the POSIX `dirname` reads as
  // one file name.
  const sidebarFile = toPosixPath(resolved.apiDocSettings.sidebarFile);
  await mkdir(dirname(sidebarFile), { recursive: true });
  await writeFile(sidebarFile, '[]\n');
  const vaultDirectory = config.vaultDirectory ?? 'demo-vault';
  return generateDemoVaultDocs({
    basePath: resolved.basePath,
    codeBlockLanguages: config.codeBlockLanguages,
    contentDocsDirectory: resolved.contentDocsDirectory,
    // Each page's `Edit page` link opens the note it was generated from: the generated page file is gitignored.
    editLinkBaseUrl: resolved.editLinkBaseUrl,
    guidesDirectory: resolved.guidesDirectory,
    openVaultNote: config.openVaultNote,
    publicDirectory: resolved.publicDirectory,
    startNote: config.startNote,
    vaultDirectory: join(toPosixPath(resolved.rootDirectory), vaultDirectory),
    vaultRepositoryPath: vaultDirectory
  });
}

function getScriptArguments(): string[] {
  const [, , ...scriptArguments] = process.argv;
  return scriptArguments;
}
