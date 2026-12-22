/**
 * @file
 *
 * Generates a plugin's documentation pages from its demo vault.
 *
 * The demo vault is the plugin's documentation: each numbered note at its root explains one feature and lets the
 * reader try it. This module turns the vault into Starlight content before `astro build` runs, so the site is never
 * written separately. The start note (`00 Start.md`) becomes the site's index, every other note at the vault root a
 * page of the sidebar's guides group, ordered by its leading number, and every note in a folder a page under
 * `vault/`, listed in the sidebar by {@link buildDemoVaultSidebar}. The files the notes link or embed are copied into
 * the site's public folder. Each run rebuilds everything it owns: `index.md`, the guides folder and `vault/` under the
 * content folder, and `vault-files/` under the public one.
 */

import {
  dirname,
  join,
  normalizePath,
  toPosixPath
} from '@mnaoumov/typescript-lib/path';
import { getMandatoryNamedGroup } from '@mnaoumov/typescript-lib/reg-exp';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile
} from 'node:fs/promises';

import type {
  CodeBlockLanguages,
  DemoVaultLinkTarget,
  VaultOnlyTextFinding
} from './demo-vault-docs-markdown.ts';

import {
  convertDemoVaultNote,
  DOCS_SITE_END_MARKER,
  DOCS_SITE_VAULT_ONLY_MARKER,
  findVaultOnlyText,
  getNoteTitleFromPath,
  readDemoVaultNoteSettings,
  toRouteSegment
} from './demo-vault-docs-markdown.ts';

/**
 * Where one note of the vault is written and served.
 */
export interface DemoVaultPageRoute {
  /**
   * The page file's path under the content folder, e.g. `vault/topics/central-topic.md`.
   */
  readonly outputPath: string;

  /**
   * The page's route, with the base path and a trailing slash.
   */
  readonly route: string;

  /**
   * The page's position in its sidebar group, or `null`.
   */
  readonly sidebarOrder: null | number;
}

/**
 * A group of the sidebar: one folder of the vault.
 */
export interface DemoVaultSidebarGroup {
  /**
   * Whether the group starts collapsed. `Starlight` still opens the group holding the current page.
   */
  readonly collapsed: boolean;

  /**
   * The folder's pages, then its subfolders.
   */
  readonly items: readonly DemoVaultSidebarItem[];

  /**
   * The folder's name, without a leading number.
   */
  readonly label: string;
}

/**
 * An item of the sidebar, in the shape `Starlight`'s `sidebar` option takes.
 */
export type DemoVaultSidebarItem = DemoVaultSidebarGroup | DemoVaultSidebarLink;

/**
 * A page of the sidebar, named by its content slug, so `Starlight` fails the build on a slug that names no page.
 */
export interface DemoVaultSidebarLink {
  /**
   * The link's label: `Overview` on a folder's page, whose title is usually the group's label again. Left out, it is
   * the page title.
   */
  readonly label?: string;

  /**
   * The page's content slug, e.g. `vault/topics/central-topic`.
   */
  readonly slug: string;
}

/**
 * Options of {@link generateDemoVaultDocs}.
 */
export interface GenerateDemoVaultDocsParams extends PlanDemoVaultRoutesOptions {
  /**
   * The language each fenced code block language of the vault is highlighted as on the site.
   */
  readonly codeBlockLanguages?: CodeBlockLanguages | undefined;

  /**
   * The site's content folder, `<docs>/src/content/docs`.
   */
  readonly contentDocsDirectory: string;

  /**
   * The base of the repository's edit URLs, ending in `/`, e.g. `https://github.com/<owner>/<repo>/edit/main/`. Each
   * page's `Edit page` link is this base followed by {@link vaultRepositoryPath} and the note's path, so it opens the
   * note the page was generated from. Left out, every page's link is turned off: the generated page file is gitignored,
   * so the site-wide link to it would answer 404.
   */
  readonly editLinkBaseUrl?: string | undefined;

  /**
   * The site's public folder, `<docs>/public`.
   */
  readonly publicDirectory: string;

  /**
   * The demo vault's folder.
   */
  readonly vaultDirectory: string;

  /**
   * The demo vault's folder relative to the repository root, with `/` separators, which the edit links name.
   *
   * @default 'demo-vault'
   */
  readonly vaultRepositoryPath?: string | undefined;
}

/**
 * What {@link generateDemoVaultDocs} wrote.
 */
export interface GenerateDemoVaultDocsResult {
  /**
   * The vault paths of the attachments copied into the public folder.
   */
  readonly attachmentPaths: readonly string[];

  /**
   * Every note's route, by its vault path.
   */
  readonly routes: ReadonlyMap<string, DemoVaultPageRoute>;
}

/**
 * Options of {@link planDemoVaultRoutes}.
 */
export interface PlanDemoVaultRoutesOptions {
  /**
   * The site's base path, e.g. `/obsidian-advanced-metadata-cache`.
   */
  readonly basePath: string;

  /**
   * The folder under the content folder the vault's root notes are written to. It must be the site's guides folder,
   * which the sidebar is generated from.
   *
   * @default 'guides'
   */
  readonly guidesDirectory?: string | undefined;

  /**
   * The folder under the content folder the notes in the vault's folders are written to.
   *
   * @default 'vault'
   */
  readonly materialsDirectory?: string | undefined;

  /**
   * The vault-root note explaining how to open the vault, which every try-me page links to. A missing note shows
   * the try-me aside without a link.
   *
   * @default 'README.md'
   */
  readonly openVaultNote?: string | undefined;

  /**
   * The vault-root note that becomes the site's index page.
   *
   * @default '00 Start.md'
   */
  readonly startNote?: string | undefined;
}

/**
 * The folder under the public folder the vault's attachments are copied to.
 */
export const DEMO_VAULT_FILES_DIRECTORY = 'vault-files';

const ASSETS_FOLDER = '_assets';
const DEFAULT_GUIDES_DIRECTORY = 'guides';
const INDEX_ROUTE_SEGMENT = 'index';
const DEFAULT_MATERIALS_DIRECTORY = 'vault';
const DEFAULT_OPEN_VAULT_NOTE = 'README.md';
const DEFAULT_START_NOTE = '00 Start.md';
const DEFAULT_VAULT_REPOSITORY_PATH = 'demo-vault';
const OPEN_VAULT_ROUTE_SEGMENT = 'demo-vault';
const LEADING_NUMBER_REG_EXP = /^(?<Number>\d+)\s/;
const OPEN_VAULT_SIDEBAR_ORDER = 9999;
const VAULT_ONLY_FINDING_LABELS: Readonly<Record<VaultOnlyTextFinding['kind'], string>> = {
  'code-button': 'a code-button block',
  'demo-setup-call': 'a demoSetup.ts call',
  'welcome': 'a welcome to the demo vault'
};

const FOLDER_PAGE_NOTE_NAME_REG_EXP = /^(?:index|readme)\.md$/i;
const INDEX_OUTPUT_SUFFIX = '/index';
const FOLDER_PAGE_LABEL = 'Overview';

interface ResolveVaultPathParams {
  readonly isWikilink: boolean;
  readonly linkPath: string;
  readonly notePath: string;
  readonly vaultPaths: readonly string[];
  readonly vaultPathSet: ReadonlySet<string>;
}

interface SidebarFolder {
  readonly folders: Map<string, SidebarFolder>;
  readonly notes: SidebarNote[];
}

interface SidebarNote {
  readonly fileName: string;
  readonly slug: string;
}

/**
 * Builds the sidebar entries of the notes in the vault's folders, which the guides group, generated from the guides
 * folder, does not list.
 *
 * Each folder is a collapsed group labelled with its name without a leading number, nested as the folders are. A
 * group lists its folder's page first (a folder note, an `Index.md` or a `README.md`), then its other notes by name,
 * then its subfolders by name; the folder's page is labelled `Overview`. The start note and the vault-root notes are
 * left out: the site title and the guides group link them.
 *
 * @param routes - Every note's route, by its vault path, as {@link planDemoVaultRoutes} returns them.
 * @returns The sidebar items, empty when no note sits in a folder.
 */
export function buildDemoVaultSidebar(routes: ReadonlyMap<string, DemoVaultPageRoute>): DemoVaultSidebarItem[] {
  const root: SidebarFolder = { folders: new Map(), notes: [] };
  for (const [notePath, route] of routes) {
    const segments = notePath.split('/');
    const fileName = ensureNonNullable(segments.pop());
    if (segments.length === 0) {
      continue;
    }

    let folder = root;
    for (const segment of segments) {
      let child = folder.folders.get(segment);
      if (child === undefined) {
        child = { folders: new Map(), notes: [] };
        folder.folders.set(segment, child);
      }

      folder = child;
    }

    folder.notes.push({ fileName, slug: toContentSlug(route.outputPath) });
  }

  return toSidebarItems(root);
}

/**
 * Generates the site's pages from the demo vault.
 *
 * @param params - The vault and the site's folders.
 * @returns The routes and the copied attachments.
 */
export async function generateDemoVaultDocs(params: GenerateDemoVaultDocsParams): Promise<GenerateDemoVaultDocsResult> {
  const contentDocsDirectory = toPosixPath(params.contentDocsDirectory);
  const publicDirectory = toPosixPath(params.publicDirectory);
  const vaultDirectory = toPosixPath(params.vaultDirectory);
  const guidesDirectory = params.guidesDirectory ?? DEFAULT_GUIDES_DIRECTORY;
  const materialsDirectory = params.materialsDirectory ?? DEFAULT_MATERIALS_DIRECTORY;
  const openVaultNote = params.openVaultNote ?? DEFAULT_OPEN_VAULT_NOTE;

  const allVaultPaths = await listVaultFiles(vaultDirectory);
  const sources = new Map<string, string>();
  for (const path of allVaultPaths) {
    if (isNotePath(path)) {
      sources.set(path, await readFile(join(vaultDirectory, path), 'utf-8'));
    }
  }

  // A note that is not published is left out of the vault the links resolve against, so a link to it renders as text
  // rather than copying the note as an attachment.
  const unpublishedPaths = new Set([...sources].filter(([, source]) => !readDemoVaultNoteSettings(source).publish).map(([path]) => path));
  const vaultPaths = allVaultPaths.filter((path) => !unpublishedPaths.has(path));
  const notePaths = vaultPaths.filter((path) => isNotePath(path));
  const routes = planDemoVaultRoutes(notePaths, params);
  const vaultPathSet = new Set(vaultPaths);
  const attachmentPaths = new Set<string>();

  await rm(join(contentDocsDirectory, 'index.md'), { force: true });
  await rm(join(contentDocsDirectory, guidesDirectory), { force: true, recursive: true });
  await rm(join(contentDocsDirectory, materialsDirectory), { force: true, recursive: true });
  await rm(join(publicDirectory, DEMO_VAULT_FILES_DIRECTORY), { force: true, recursive: true });

  const openVaultRoute = routes.get(openVaultNote)?.route ?? null;
  const vaultOnlyFindings: string[] = [];

  for (const [notePath, route] of routes) {
    const source = ensureNonNullable(sources.get(notePath));
    const editUrl = params.editLinkBaseUrl === undefined
      ? false
      : getEditUrl(params.editLinkBaseUrl, params.vaultRepositoryPath ?? DEFAULT_VAULT_REPOSITORY_PATH, notePath);
    const page = convertDemoVaultNote({ editUrl, sidebarOrder: route.sidebarOrder, source }, {
      codeBlockLanguages: params.codeBlockLanguages,
      notePath,
      openVaultRoute: notePath === openVaultNote || openVaultRoute === null ? null : toRelativeUrl(route.route, openVaultRoute),
      resolveLink: (linkPath, isWikilink) => {
        const targetPath = resolveVaultPath({ isWikilink, linkPath, notePath, vaultPaths, vaultPathSet });
        if (targetPath === null) {
          return null;
        }

        const target = toLinkTarget(targetPath, routes, params.basePath, attachmentPaths);
        return target.kind === 'note'
          ? { kind: 'note', route: toRelativeUrl(route.route, target.route) }
          : { embedUrl: target.embedUrl, kind: 'attachment', url: toRelativeUrl(route.route, target.url) };
      }
    });

    for (const finding of findVaultOnlyText(page.markdown)) {
      vaultOnlyFindings.push(`${notePath} (${route.outputPath}:${String(finding.lineNumber)}) ${VAULT_ONLY_FINDING_LABELS[finding.kind]}: ${finding.text}`);
    }

    const outputPath = join(contentDocsDirectory, route.outputPath);
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, page.markdown);
  }

  if (vaultOnlyFindings.length > 0) {
    throw new Error([
      'The docs site would publish text that works only inside the demo vault:',
      ...vaultOnlyFindings.map((finding) => `  ${finding}`),
      `Leave it out of the site by putting ${DOCS_SITE_VAULT_ONLY_MARKER} on the line before it and ${DOCS_SITE_END_MARKER} on the line after it in the note. A Try it section and a code-button that calls demoSetup.ts are left out by themselves.`
    ].join('\n'));
  }

  for (const attachmentPath of attachmentPaths) {
    const outputPath = join(publicDirectory, DEMO_VAULT_FILES_DIRECTORY, attachmentPath);
    await mkdir(dirname(outputPath), { recursive: true });
    await copyFile(join(vaultDirectory, attachmentPath), outputPath);
  }

  return { attachmentPaths: [...attachmentPaths].sort(), routes };
}

/**
 * Decides where every note of the vault is written and served.
 *
 * @param notePaths - The vault paths of the notes, with `/` separators.
 * @param options - The site's options.
 * @returns Each note's route, by its vault path.
 */
export function planDemoVaultRoutes(notePaths: readonly string[], options: PlanDemoVaultRoutesOptions): Map<string, DemoVaultPageRoute> {
  const guidesDirectory = options.guidesDirectory ?? DEFAULT_GUIDES_DIRECTORY;
  const materialsDirectory = options.materialsDirectory ?? DEFAULT_MATERIALS_DIRECTORY;
  const startNote = options.startNote ?? DEFAULT_START_NOTE;
  const openVaultNote = options.openVaultNote ?? DEFAULT_OPEN_VAULT_NOTE;
  const base = options.basePath.replace(/\/$/, '');

  const routes = new Map<string, DemoVaultPageRoute>();
  const usedOutputPaths = new Map<string, string>();
  const usedRoutes = new Map<string, string>();
  for (const notePath of [...notePaths].sort()) {
    const segments = notePath.split('/');
    const fileName = notePath.slice(notePath.lastIndexOf('/') + 1);
    const name = fileName.replace(/\.md$/i, '');
    let routeSegments: string[];
    let sidebarOrder: null | number = null;
    if (notePath === startNote) {
      routeSegments = [];
    } else if (segments.length === 1) {
      routeSegments = [guidesDirectory, notePath === openVaultNote ? OPEN_VAULT_ROUTE_SEGMENT : toRouteSegment(name)];
      const leadingNumberMatch = LEADING_NUMBER_REG_EXP.exec(name);
      sidebarOrder = notePath === openVaultNote
        ? OPEN_VAULT_SIDEBAR_ORDER
        : (leadingNumberMatch === null ? null : Number(getMandatoryNamedGroup(leadingNumberMatch, 'Number')));
    } else {
      // A folder note (`!.md`, the name with no letter or digit) becomes its folder's page.
      const nameSegment = toRouteSegment(name);
      routeSegments = [materialsDirectory, ...segments.slice(0, -1).map((segment) => toRouteSegment(segment)), ...(nameSegment === '' ? [] : [nameSegment])];
    }

    if (routeSegments.includes('')) {
      throw new Error(`The demo-vault note ${notePath} has no letter or digit in its name to route it by. Rename it, or set publish: false on it.`);
    }

    const outputPath = routeSegments.length === 0 ? 'index.md' : `${routeSegments.join('/')}.md`;
    const owner = usedOutputPaths.get(outputPath);
    if (owner !== undefined) {
      throw new Error(`The demo-vault notes ${owner} and ${notePath} would both be written to ${outputPath}. Rename one of them.`);
    }

    // Starlight serves a page file named `index.md` at its folder's route, so a note named `Index.md` is routed there,
    // and its links are written relative to that route.
    const routedSegments = routeSegments.at(-1) === INDEX_ROUTE_SEGMENT ? routeSegments.slice(0, -1) : routeSegments;
    const route = `${base}/${routedSegments.map((segment) => `${segment}/`).join('')}`;
    const routeOwner = usedRoutes.get(route);
    if (routeOwner !== undefined) {
      throw new Error(`The demo-vault notes ${routeOwner} and ${notePath} would both be served at ${route}. Rename one of them.`);
    }

    usedOutputPaths.set(outputPath, notePath);
    usedRoutes.set(route, notePath);
    routes.set(notePath, { outputPath, route, sidebarOrder });
  }

  return routes;
}

/**
 * Turns a site URL into one relative to a page, which is how every generated link is written.
 *
 * An absolute `/<repo>/guides/...` link on the site's index page lost its base path in the built site and pointed at
 * the account's root, which the link check reported (the trial build of 2026-11-29); the same link on any other page
 * was rewritten correctly by `satteriRelativeLinks` from `@mnaoumov/typescript-dev-toolkit`. A relative link needs no
 * rewrite and survives a changed base.
 *
 * @param fromRoute - The page's route, ending in `/`.
 * @param toUrl - The target's URL, with the base path.
 * @returns The relative URL.
 */
export function toRelativeUrl(fromRoute: string, toUrl: string): string {
  const fromSegments = fromRoute.split('/').filter((segment) => segment !== '');
  const toSegments = toUrl.split('/');
  const isFolder = toUrl.endsWith('/');
  const targetSegments = toSegments.filter((segment) => segment !== '');
  let common = 0;
  while (common < fromSegments.length && common < targetSegments.length && fromSegments[common] === targetSegments[common]) {
    common++;
  }

  const up = fromSegments.length - common;
  const rest = targetSegments.slice(common).join('/');
  const prefix = up === 0 ? './' : '../'.repeat(up);
  return `${prefix}${rest}${isFolder && rest !== '' ? '/' : ''}`;
}

function compareNames(left: string, right: string): number {
  return left.localeCompare(right, 'en', { numeric: true });
}

function getEditUrl(editLinkBaseUrl: string, vaultRepositoryPath: string, notePath: string): string {
  const base = editLinkBaseUrl.endsWith('/') ? editLinkBaseUrl : `${editLinkBaseUrl}/`;
  const segments = [...toPosixPath(vaultRepositoryPath).split('/'), ...notePath.split('/')].filter((segment) => segment !== '' && segment !== '.');
  return `${base}${segments.map((segment) => encodeURIComponent(segment)).join('/')}`;
}

function isFolderPageNote(fileName: string): boolean {
  return FOLDER_PAGE_NOTE_NAME_REG_EXP.test(fileName) || toRouteSegment(fileName.replace(/\.md$/i, '')) === '';
}

function isNotePath(path: string): boolean {
  return path.toLowerCase().endsWith('.md');
}

async function listVaultFiles(vaultDirectory: string): Promise<string[]> {
  const entries = await readdir(vaultDirectory, { recursive: true, withFileTypes: true });
  const paths: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }

    const relativeFolder = toPosixPath(entry.parentPath).slice(toPosixPath(vaultDirectory).length).replace(/^\//, '');
    const path = relativeFolder === '' ? entry.name : `${relativeFolder}/${entry.name}`;
    // Obsidian's configuration is the vault's machinery, not its content. `_assets` holds machinery too (the demo setup
    // scripts) beside the attachments the notes embed, so a note there is never a page, while any other file there is
    // copied to the site once a note links or embeds it.
    const segments = path.split('/');
    if (segments.some((segment) => segment.startsWith('.')) || (segments.includes(ASSETS_FOLDER) && isNotePath(path))) {
      continue;
    }

    paths.push(path);
  }

  return paths.sort();
}

function resolveVaultPath(params: ResolveVaultPathParams): null | string {
  const { isWikilink, linkPath, notePath, vaultPaths, vaultPathSet } = params;
  const candidates: string[] = [];
  if (isWikilink) {
    candidates.push(linkPath, `${linkPath}.md`);
  } else {
    const noteFolder = notePath.includes('/') ? notePath.slice(0, notePath.lastIndexOf('/')) : '';
    const resolved = normalizePath(noteFolder === '' ? linkPath : `${noteFolder}/${linkPath}`).replace(/^\.\//, '');
    candidates.push(resolved, `${resolved}.md`);
  }

  const exact = candidates.find((candidate) => vaultPathSet.has(candidate));
  if (exact !== undefined || !isWikilink) {
    return exact ?? null;
  }

  // Obsidian resolves a wikilink by name: the shortest path ending in it.
  const suffixes = [`/${linkPath}`, `/${linkPath}.md`];
  const byName = vaultPaths
    .filter((path) => suffixes.some((suffix) => `/${path}`.endsWith(suffix)))
    .sort((left, right) => left.length - right.length || left.localeCompare(right));
  return byName[0] ?? null;
}

// `Starlight` names a content entry by its path without the extension, and an `index` file by its folder.
function toContentSlug(outputPath: string): string {
  const withoutExtension = outputPath.replace(/\.md$/, '');
  return withoutExtension.endsWith(INDEX_OUTPUT_SUFFIX) ? withoutExtension.slice(0, -INDEX_OUTPUT_SUFFIX.length) : withoutExtension;
}

function toLinkTarget(
  targetPath: string,
  routes: ReadonlyMap<string, DemoVaultPageRoute>,
  basePath: string,
  attachmentPaths: Set<string>
): DemoVaultLinkTarget {
  const route = routes.get(targetPath);
  if (route !== undefined) {
    return { kind: 'note', route: route.route };
  }

  attachmentPaths.add(targetPath);
  const base = basePath.replace(/\/$/, '');
  const url = `${base}/${DEMO_VAULT_FILES_DIRECTORY}/${targetPath.split('/').map((segment) => encodeURIComponent(segment)).join('/')}`;
  return { embedUrl: url, kind: 'attachment', url };
}

function toSidebarItems(folder: SidebarFolder): DemoVaultSidebarItem[] {
  const notes = [...folder.notes].sort((left, right) => Number(isFolderPageNote(right.fileName)) - Number(isFolderPageNote(left.fileName)) || compareNames(left.fileName, right.fileName));
  const folders = [...folder.folders].sort(([left], [right]) => compareNames(left, right));
  return [
    ...notes.map((note): DemoVaultSidebarLink => isFolderPageNote(note.fileName) ? { label: FOLDER_PAGE_LABEL, slug: note.slug } : { slug: note.slug }),
    ...folders.map(([name, child]): DemoVaultSidebarGroup => ({ collapsed: true, items: toSidebarItems(child), label: getNoteTitleFromPath(name) }))
  ];
}
