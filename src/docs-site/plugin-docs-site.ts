/**
 * @file
 *
 * The `docs:build` and `docs:dev` commands of a plugin's documentation site, built from its demo vault.
 *
 * A library's site documents its API, generated from `src/`. A plugin's `src/` is not an API anyone imports, so its
 * site is its demo vault instead: {@link buildPluginDocsSite} generates the pages from the vault
 * (`demo-vault-docs.ts`), then runs the same Open Graph cards, `astro build` and link check the library sites run,
 * and checks that the sidebar lists every built page. The site's `astro.config.ts` is the same one-line
 * `defineDocsSiteConfig` call a library's is: the vault folders' sidebar groups reach it through the generated
 * sidebar file a library site fills with its API reference.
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
import { getMandatoryNamedGroup } from '@mnaoumov/typescript-lib/reg-exp';
import {
  mkdir,
  readdir,
  readFile,
  writeFile
} from 'node:fs/promises';
import process from 'node:process';

import type { CodeBlockLanguages } from './demo-vault-docs-markdown.ts';
import type { GenerateDemoVaultDocsResult } from './demo-vault-docs.ts';

import {
  buildDemoVaultSidebar,
  generateDemoVaultDocs
} from './demo-vault-docs.ts';

/**
 * Parameters of {@link assertSidebarListsEveryPage}.
 */
export interface AssertSidebarListsEveryPageParams {
  /**
   * The site's base path, e.g. `/obsidian-sample`.
   */
  readonly basePath: string;

  /**
   * The pages the sidebar deliberately does not list, with the reason, by route relative to the base path.
   */
  readonly excludedPages?: Readonly<Record<string, string>> | undefined;

  /**
   * The built site's folder.
   */
  readonly outputDirectory: string;
}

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
   * The built pages the sidebar deliberately does not list, each with the reason, by its route relative to the site's
   * base path, e.g. `{ 'vault/fixtures/target/': 'only a link target of the rename demo' }`. The build fails on any
   * other page the sidebar does not link, and on an entry naming no built page or a page the sidebar does link.
   */
  readonly sidebarExcludedPages?: Readonly<Record<string, string>>;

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

const MAIN_SIDEBAR_MARKER = 'aria-label="Main"';
const NAV_END_TAG = '</nav>';
const HREF_REG_EXP = /href="(?<Href>[^"]+)"/g;
const PAGE_FILE_NAME = 'index.html';
const JSON_INDENT = 2;

/**
 * Fails when a built page has no entry in the site's sidebar, so a reader browsing the site can reach every page.
 *
 * Every page of the site renders the same `Starlight` sidebar, the `nav` labelled `Main`; this reads the links in it on
 * every page. The site's index is left out, since the site title links it.
 *
 * @param params - The built site and the deliberate exclusions.
 */
export async function assertSidebarListsEveryPage(params: AssertSidebarListsEveryPageParams): Promise<void> {
  const outputDirectory = toPosixPath(params.outputDirectory);
  const base = params.basePath.replace(/\/$/, '');
  const entries = await readdir(outputDirectory, { recursive: true, withFileTypes: true });
  const pageRoutes: string[] = [];
  const sidebarLinks = new Set<string>();
  for (const entry of entries) {
    if (!entry.isFile() || entry.name !== PAGE_FILE_NAME) {
      continue;
    }

    const folder = toPosixPath(entry.parentPath).slice(outputDirectory.length).replace(/^\//, '');
    if (folder !== '') {
      pageRoutes.push(`${folder}/`);
    }

    for (const href of readSidebarLinks(await readFile(join(outputDirectory, folder, PAGE_FILE_NAME), 'utf-8'))) {
      sidebarLinks.add(href);
    }
  }

  // The reasons are for the site's readers; only the routes are checked.
  const excludedPages = new Set(Object.keys(params.excludedPages ?? {}).map((route) => normalizeRoute(route)));
  const listedRoutes = new Set([...sidebarLinks].filter((href) => href.startsWith(`${base}/`)).map((href) => href.slice(base.length + 1)));
  const problems: string[] = [];
  for (const route of pageRoutes.sort()) {
    if (!listedRoutes.has(route) && !excludedPages.has(route)) {
      problems.push(`${route} has no sidebar entry. Give it one, or list it in sidebarExcludedPages with the reason.`);
    }
  }

  const pageRouteSet = new Set(pageRoutes);
  for (const route of [...excludedPages].sort()) {
    if (!pageRouteSet.has(route)) {
      problems.push(`sidebarExcludedPages lists ${route}, which is not a built page. Remove the entry.`);
    } else if (listedRoutes.has(route)) {
      problems.push(`sidebarExcludedPages lists ${route}, which the sidebar links. Remove the entry.`);
    }
  }

  if (problems.length > 0) {
    throw new Error(`The docs site's sidebar does not match its pages:\n${problems.map((problem) => `  ${problem}`).join('\n')}`);
  }
}

/**
 * Builds the site: generates the pages from the demo vault and the Open Graph cards, runs `astro build`, then checks
 * every link of the output and that the sidebar lists every page. With {@link DocsSiteConfig.repoHomepage} on, it then checks the repository's GitHub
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
  await assertSidebarListsEveryPage({
    basePath: resolved.basePath,
    excludedPages: config.sidebarExcludedPages,
    outputDirectory: resolved.distDirectory
  });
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
 * Generates the site's pages from the demo vault, and writes the sidebar groups of the vault's folders into the
 * generated sidebar file, which a library site fills with its API reference: a plugin site has none.
 *
 * @param config - The site's configuration.
 * @returns What was generated.
 */
export async function generatePluginDocsSiteContent(config: PluginDocsSiteConfig): Promise<GenerateDemoVaultDocsResult> {
  const resolved = resolveDocsSiteConfig(config);
  // The resolved paths come from `node:path`, so on Windows they hold backslashes, which the POSIX `dirname` reads as
  // one file name.
  const sidebarFile = toPosixPath(resolved.apiDocSettings.sidebarFile);
  const vaultDirectory = config.vaultDirectory ?? 'demo-vault';
  const result = await generateDemoVaultDocs({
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
  await mkdir(dirname(sidebarFile), { recursive: true });
  await writeFile(sidebarFile, `${JSON.stringify(buildDemoVaultSidebar(result.routes), null, JSON_INDENT)}\n`);
  return result;
}

function getScriptArguments(): string[] {
  const [, , ...scriptArguments] = process.argv;
  return scriptArguments;
}

function normalizeRoute(route: string): string {
  return `${route.replaceAll(/^\/+|\/+$/g, '')}/`;
}

function readSidebarLinks(html: string): string[] {
  const start = html.indexOf(MAIN_SIDEBAR_MARKER);
  if (start === -1) {
    return [];
  }

  const end = html.indexOf(NAV_END_TAG, start);
  const sidebar = html.slice(start, end === -1 ? undefined : end);
  return [...sidebar.matchAll(HREF_REG_EXP)].map((match) => getMandatoryNamedGroup(match, 'Href'));
}
