/**
 * @file
 *
 * Verifies the `docs:build` and `docs:dev` commands of a plugin's documentation site.
 */

import { assertDocsLinksResolve } from '@mnaoumov/typescript-dev-toolkit/docs-site/docs-links';
import { generateOgImages } from '@mnaoumov/typescript-dev-toolkit/docs-site/og-images';
import { syncRepoHomepage } from '@mnaoumov/typescript-dev-toolkit/docs-site/repo-homepage';
import { execFromRoot } from '@mnaoumov/typescript-dev-toolkit/root';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginDocsSiteConfig } from './plugin-docs-site.ts';

import {
  assertSidebarListsEveryPage,
  buildPluginDocsSite,
  devPluginDocsSite,
  generatePluginDocsSiteContent
} from './plugin-docs-site.ts';

vi.mock('@mnaoumov/typescript-dev-toolkit/docs-site/docs-links', () => ({ assertDocsLinksResolve: vi.fn() }));
vi.mock('@mnaoumov/typescript-dev-toolkit/docs-site/og-images', () => ({ generateOgImages: vi.fn() }));
vi.mock('@mnaoumov/typescript-dev-toolkit/docs-site/repo-homepage', () => ({ syncRepoHomepage: vi.fn() }));
vi.mock('@mnaoumov/typescript-dev-toolkit/root', () => ({ execFromRoot: vi.fn() }));

let folder = '';

function makeConfig(overrides: Partial<PluginDocsSiteConfig> = {}): PluginDocsSiteConfig {
  return { repo: 'obsidian-sample', rootDirectory: folder, title: 'Sample', ...overrides };
}

function writePage(route: string, sidebarLinks: readonly string[]): void {
  const pageFolder = join(folder, 'docs', 'dist', ...route.split('/').filter((segment) => segment !== ''));
  mkdirSync(pageFolder, { recursive: true });
  const links = sidebarLinks.map((href) => `<a href="${href}">x</a>`).join('');
  writeFileSync(join(pageFolder, 'index.html'), `<a href="/outside/"></a><nav class="sidebar" aria-label="Main">${links}</nav><a href="/after/"></a>`);
}

describe('plugin docs site', () => {
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'plugin-docs-site-'));
    writeFileSync(join(folder, 'package.json'), JSON.stringify({ name: 'sample', version: '1.2.3' }));
    mkdirSync(join(folder, 'demo-vault'));
    writeFileSync(join(folder, 'demo-vault', '00 Start.md'), '# Start\n');
    vi.clearAllMocks();
  });

  afterEach(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  it('should generate the pages from the vault and an empty API sidebar', async () => {
    mkdirSync(join(folder, 'vault'));
    writeFileSync(join(folder, 'vault', 'Home.md'), '# Home\n');
    const result = await generatePluginDocsSiteContent(makeConfig({ startNote: 'Home.md', vaultDirectory: 'vault' }));
    expect([...result.routes.keys()]).toEqual(['Home.md']);
    expect(readFileSync(join(folder, 'docs', 'src', 'generated-sidebar.json'), 'utf-8')).toBe('[]\n');
    const index = readFileSync(join(folder, 'docs', 'src', 'content', 'docs', 'index.md'), 'utf-8');
    expect(index).toContain('title: Home');
    // The generated page is gitignored, so its edit link opens the vault note instead.
    expect(index).toContain('editUrl: https://github.com/mnaoumov/obsidian-sample/edit/main/vault/Home.md');
  });

  it('should write a sidebar group for every vault folder', async () => {
    mkdirSync(join(folder, 'demo-vault', '01 Where your code lives'));
    writeFileSync(join(folder, 'demo-vault', '01 Where your code lives', '04 Relative path.md'), '# Relative path\n');
    await generatePluginDocsSiteContent(makeConfig());
    expect(JSON.parse(readFileSync(join(folder, 'docs', 'src', 'generated-sidebar.json'), 'utf-8'))).toEqual([
      { collapsed: true, items: [{ slug: 'vault/where-your-code-lives/relative-path' }], label: 'Where your code lives' }
    ]);
  });

  it('should build the site and check its links, leaving the homepage alone by default', async () => {
    writePage('', []);
    await buildPluginDocsSite(makeConfig());
    expect(readFileSync(join(folder, 'docs', 'src', 'content', 'docs', 'index.md'), 'utf-8')).toContain('title: Start');
    expect(vi.mocked(generateOgImages)).toHaveBeenCalledWith(expect.objectContaining({ brandText: 'sample' }));
    expect(vi.mocked(execFromRoot)).toHaveBeenCalledWith(['astro', 'build'], { cwd: folder });
    expect(vi.mocked(assertDocsLinksResolve)).toHaveBeenCalledWith({
      outputDirectory: join(folder, 'docs', 'dist'),
      siteBaseUrl: 'https://mnaoumov.dev/obsidian-sample/'
    });
    expect(vi.mocked(syncRepoHomepage)).not.toHaveBeenCalled();
  });

  it('should fail the build on a page the sidebar does not list', async () => {
    writePage('', []);
    writePage('vault/topics/hidden', []);
    await expect(buildPluginDocsSite(makeConfig())).rejects.toThrow('vault/topics/hidden/ has no sidebar entry.');
    expect(vi.mocked(syncRepoHomepage)).not.toHaveBeenCalled();
  });

  it('should sync the homepage when asked', async () => {
    writePage('', []);
    await buildPluginDocsSite(makeConfig({ repoHomepage: 'set' }));
    expect(vi.mocked(syncRepoHomepage)).toHaveBeenCalledWith({
      homepageUrl: 'https://mnaoumov.dev/obsidian-sample/',
      mode: 'set',
      owner: 'mnaoumov',
      repo: 'obsidian-sample'
    });
  });

  it('should serve the site with astro dev, passing the given arguments or the script ones', async () => {
    await devPluginDocsSite(makeConfig(), ['--port', '4399']);
    expect(vi.mocked(execFromRoot)).toHaveBeenCalledWith(['astro', 'dev', '--port', '4399'], {
      cwd: folder,
      env: { ASTRO_DEV_BACKGROUND: '1' },
      isInteractive: true
    });

    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'script', '--host']);
    await devPluginDocsSite(makeConfig());
    expect(vi.mocked(execFromRoot)).toHaveBeenLastCalledWith(['astro', 'dev', '--host'], expect.anything());
  });
});

describe('assertSidebarListsEveryPage', () => {
  const BASE_PATH = '/obsidian-sample/';

  function assertPages(excludedPages?: Readonly<Record<string, string>>): Promise<void> {
    return assertSidebarListsEveryPage({ basePath: BASE_PATH, excludedPages, outputDirectory: join(folder, 'docs', 'dist') });
  }

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'plugin-docs-sidebar-'));
  });

  afterEach(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  it('should pass when the sidebar of some page links every page but the index', async () => {
    writePage('', []);
    writePage('guides/feature', ['/obsidian-sample/guides/feature/', '/obsidian-sample/vault/topics/deep/']);
    writePage('vault/topics/deep', []);
    mkdirSync(join(folder, 'docs', 'dist', 'og'), { recursive: true });
    writeFileSync(join(folder, 'docs', 'dist', 'og', 'card.png'), 'png');
    writeFileSync(join(folder, 'docs', 'dist', '404.html'), '');
    await expect(assertPages()).resolves.toBeUndefined();
  });

  it('should ignore links outside the sidebar and read a sidebar left unclosed', async () => {
    writePage('guides/feature', ['/obsidian-sample/guides/feature/']);
    writePage('vault/after', []);
    writeFileSync(join(folder, 'docs', 'dist', 'index.html'), '<nav aria-label="Main"><a href="/obsidian-sample/vault/after/">x</a>');
    await expect(assertPages()).resolves.toBeUndefined();

    writeFileSync(join(folder, 'docs', 'dist', 'index.html'), '<a href="/obsidian-sample/vault/after/">x</a>');
    await expect(assertPages()).rejects.toThrow(
      'The docs site\'s sidebar does not match its pages:\n  vault/after/ has no sidebar entry. Give it one, or list it in sidebarExcludedPages with the reason.'
    );
  });

  it('should accept a page excluded with its reason, and refuse a stale exclusion', async () => {
    writePage('guides/feature', ['/obsidian-sample/guides/feature/']);
    writePage('vault/fixture', []);
    await expect(assertPages({ '/vault/fixture': 'only a link target' })).resolves.toBeUndefined();
    await expect(assertPages({ 'guides/feature/': 'listed anyway', 'vault/fixture/': 'only a link target', 'vault/gone': 'removed' })).rejects.toThrow(
      'The docs site\'s sidebar does not match its pages:\n'
        + '  sidebarExcludedPages lists guides/feature/, which the sidebar links. Remove the entry.\n'
        + '  sidebarExcludedPages lists vault/gone/, which is not a built page. Remove the entry.'
    );
  });
});
