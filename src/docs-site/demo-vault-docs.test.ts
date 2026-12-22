/**
 * @file
 *
 * Verifies the generation of a plugin's documentation pages from its demo vault.
 */

import dedent from 'dedent';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
  dirname,
  join
} from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

import {
  buildDemoVaultSidebar,
  generateDemoVaultDocs,
  planDemoVaultRoutes,
  toRelativeUrl
} from './demo-vault-docs.ts';

const BASE_PATH = '/obsidian-sample/';
const FIXTURES_DIRECTORY = join(import.meta.dirname, '../../test-fixtures/demo-vault-docs');

let folder = '';

function readOutput(path: string): string {
  return readFileSync(join(folder, 'content', path), 'utf-8');
}

function writeVaultFile(path: string, content: string): void {
  const fullPath = join(folder, 'vault', path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content);
}

describe('generateDemoVaultDocs', () => {
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'demo-vault-docs-'));
  });

  afterEach(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  it('should write every published note as a page, with relative links and copied attachments', async () => {
    writeVaultFile('00 Start.md', '# Start here\n\nOpen [01 Feature](<./01 Feature.md>).\n');
    writeVaultFile('01 Feature.md', '# Feature\n\n[[Central topic]] ![[chart.png]] [Hidden](<Topics/Hidden.md>) [Typo](<Topics/Hidden.md>)\n\n```code-button\nnoop();\n```\n');
    writeVaultFile('README.md', '# Sample demo vault\n\nHow to open it.\n');
    writeVaultFile('Topics/Central topic.md', 'Back to [start](<../00 Start.md>) and [the scan](<../Files/scan 1.pdf>).\n');
    writeVaultFile('Topics/Hidden.md', '---\nobsidian-dev-toolkit:\n  docs-site:\n    publish: false\n---\nNot published.\n');
    writeVaultFile('Files/scan 1.pdf', 'pdf');
    writeVaultFile('chart.png', 'png');
    writeVaultFile('.obsidian/app.json', '{}');
    writeVaultFile('_assets/CodeScriptToolkit/demoSetup.ts', '');

    // A stale page from an earlier run is removed, and a page outside the generated folders is kept.
    mkdirSync(join(folder, 'content', 'guides'), { recursive: true });
    writeFileSync(join(folder, 'content', 'guides', 'stale.md'), '');
    writeFileSync(join(folder, 'content', 'keep.md'), '');

    const result = await generateDemoVaultDocs({
      basePath: BASE_PATH,
      contentDocsDirectory: join(folder, 'content'),
      publicDirectory: join(folder, 'public'),
      vaultDirectory: join(folder, 'vault')
    });

    expect([...result.routes.keys()]).toEqual(['00 Start.md', '01 Feature.md', 'Files/scan 1.pdf', 'README.md', 'Topics/Central topic.md'].filter((path) => path.endsWith('.md')));
    expect(result.attachmentPaths).toEqual(['Files/scan 1.pdf', 'chart.png']);
    expect(readOutput('index.md')).toBe('---\ntitle: Start here\neditUrl: false\n---\n\nOpen [Feature](./guides/feature/).\n');
    const feature = readOutput('guides/feature.md');
    expect(feature).toContain('sidebar:\n  order: 1');
    expect(feature).toContain('[open the demo vault](../demo-vault/)');
    expect(feature).toContain('[Central topic](../../vault/topics/central-topic/) ![](/obsidian-sample/vault-files/chart.png) Hidden Typo');
    expect(readOutput('guides/demo-vault.md')).toBe('---\ntitle: Sample demo vault\nsidebar:\n  order: 9999\neditUrl: false\n---\n\nHow to open it.\n');
    expect(readOutput('vault/topics/central-topic.md')).toContain('[start](../../../) and [the scan](../../../vault-files/Files/scan%201.pdf)');
    expect(existsSync(join(folder, 'content', 'vault', 'topics', 'hidden.md'))).toBe(false);
    expect(existsSync(join(folder, 'content', 'guides', 'stale.md'))).toBe(false);
    expect(existsSync(join(folder, 'content', 'keep.md'))).toBe(true);
    expect(readFileSync(join(folder, 'public', 'vault-files', 'Files', 'scan 1.pdf'), 'utf-8')).toBe('pdf');
  });

  it('should point each page\'s edit link at the note it was generated from', async () => {
    writeVaultFile('00 Start.md', '# Start\n');
    writeVaultFile('Topics/Central topic #1.md', 'Text.\n');

    await generateDemoVaultDocs({
      basePath: BASE_PATH,
      contentDocsDirectory: join(folder, 'content'),
      editLinkBaseUrl: 'https://github.com/mnaoumov/obsidian-sample/edit/main/',
      publicDirectory: join(folder, 'public'),
      vaultDirectory: join(folder, 'vault')
    });

    expect(readOutput('index.md')).toContain('editUrl: https://github.com/mnaoumov/obsidian-sample/edit/main/demo-vault/00%20Start.md\n');
    expect(readOutput('vault/topics/central-topic-1.md')).toContain(
      'editUrl: https://github.com/mnaoumov/obsidian-sample/edit/main/demo-vault/Topics/Central%20topic%20%231.md\n'
    );
  });

  it('should join an edit link base without a trailing slash and a vault folder given as ./folder/', async () => {
    writeVaultFile('00 Start.md', '# Start\n');

    await generateDemoVaultDocs({
      basePath: BASE_PATH,
      contentDocsDirectory: join(folder, 'content'),
      editLinkBaseUrl: 'https://github.com/mnaoumov/obsidian-sample/edit/main',
      publicDirectory: join(folder, 'public'),
      vaultDirectory: join(folder, 'vault'),
      vaultRepositoryPath: './docs/vault/'
    });

    expect(readOutput('index.md')).toContain('editUrl: https://github.com/mnaoumov/obsidian-sample/edit/main/docs/vault/00%20Start.md\n');
  });

  it('should show the try-me aside without a link when the vault has no open-vault note', async () => {
    writeVaultFile('01 Feature.md', '```code-button\nnoop();\n```\n');

    await generateDemoVaultDocs({
      basePath: '/obsidian-sample',
      contentDocsDirectory: join(folder, 'content'),
      guidesDirectory: 'features',
      materialsDirectory: 'notes',
      openVaultNote: 'Open.md',
      publicDirectory: join(folder, 'public'),
      startNote: 'Index.md',
      vaultDirectory: join(folder, 'vault')
    });

    expect(readOutput('features/feature.md')).toContain('its buttons run only there: open the demo vault and');
  });

  it('should publish the marked-up fixture vault with no vault-only text left', async () => {
    await generateDemoVaultDocs({
      basePath: BASE_PATH,
      contentDocsDirectory: join(folder, 'content'),
      publicDirectory: join(folder, 'public'),
      vaultDirectory: join(FIXTURES_DIRECTORY, 'passing')
    });

    const index = readOutput('index.md');
    expect(index).not.toContain('Welcome');
    expect(index).toContain('`Sample` does one thing well. Read [Feature](./guides/feature/) to see what.');
    expect(index).toContain('- [Feature](./guides/feature/)');
    const feature = readOutput('guides/feature.md');
    expect(feature).toContain(':::tip[Try this in Obsidian]');
    expect(feature).not.toContain('demoSetup');
    expect(feature).not.toContain('Step 2');
    expect(feature).toContain('2. Read the result.');
  });

  it('should fail on the fixture vault that still holds vault-only text, naming each note and line', async () => {
    await expect(generateDemoVaultDocs({
      basePath: BASE_PATH,
      contentDocsDirectory: join(folder, 'content'),
      publicDirectory: join(folder, 'public'),
      vaultDirectory: join(FIXTURES_DIRECTORY, 'failing')
    })).rejects.toThrow(dedent`
      The docs site would publish text that works only inside the demo vault:
        00 Start.md (index.md:6) a welcome to the demo vault: Welcome to the Sample demo vault. Open [Feature](./guides/feature/) and press its first button.
        01 Feature.md (guides/feature.md:17) a demoSetup.ts call: To put the notes back, run \`await require('/demoSetup.ts').resetDemo(app)\` in the console.
      Leave it out of the site by putting %% docs-site: vault-only %% on the line before it and %% docs-site: end %% on the line after it in the note. A Try it section and a code-button that calls demoSetup.ts are left out by themselves.
    `);
  });
});

describe('planDemoVaultRoutes', () => {
  it('should route the start note to the index, root notes to the guides and the rest under the vault folder', () => {
    const routes = planDemoVaultRoutes(['Topics/Sub folder/Deep note.md', 'Notes.md', '00 Start.md', '12 Tags.md'], { basePath: BASE_PATH });
    expect(Object.fromEntries(routes)).toEqual({
      '00 Start.md': { outputPath: 'index.md', route: '/obsidian-sample/', sidebarOrder: null },
      '12 Tags.md': { outputPath: 'guides/tags.md', route: '/obsidian-sample/guides/tags/', sidebarOrder: 12 },
      'Notes.md': { outputPath: 'guides/notes.md', route: '/obsidian-sample/guides/notes/', sidebarOrder: null },
      'Topics/Sub folder/Deep note.md': {
        outputPath: 'vault/topics/sub-folder/deep-note.md',
        route: '/obsidian-sample/vault/topics/sub-folder/deep-note/',
        sidebarOrder: null
      }
    });
  });

  it('should route a folder note and an Index note to the page their output file is served at', () => {
    const routes = planDemoVaultRoutes(['Topics/!.md', 'Topics/Deep/Index.md', 'Topics/Deep/Other.md'], { basePath: BASE_PATH });
    expect(Object.fromEntries(routes)).toEqual({
      'Topics/!.md': { outputPath: 'vault/topics.md', route: '/obsidian-sample/vault/topics/', sidebarOrder: null },
      'Topics/Deep/Index.md': { outputPath: 'vault/topics/deep/index.md', route: '/obsidian-sample/vault/topics/deep/', sidebarOrder: null },
      'Topics/Deep/Other.md': { outputPath: 'vault/topics/deep/other.md', route: '/obsidian-sample/vault/topics/deep/other/', sidebarOrder: null }
    });
  });

  it('should refuse two notes that would be served at the same route', () => {
    expect(() => planDemoVaultRoutes(['Topics/!.md', 'Topics/Index.md'], { basePath: BASE_PATH })).toThrow(
      'The demo-vault notes Topics/!.md and Topics/Index.md would both be served at /obsidian-sample/vault/topics/. Rename one of them.'
    );
  });

  it('should refuse a vault-root note whose name gives no route', () => {
    expect(() => planDemoVaultRoutes(['!.md'], { basePath: BASE_PATH })).toThrow(
      'The demo-vault note !.md has no letter or digit in its name to route it by. Rename it, or set publish: false on it.'
    );
  });

  it('should refuse two notes that would be written to the same page', () => {
    expect(() => planDemoVaultRoutes(['01 Tags.md', '02 Tags.md'], { basePath: BASE_PATH })).toThrow(
      'The demo-vault notes 01 Tags.md and 02 Tags.md would both be written to guides/tags.md. Rename one of them.'
    );
  });
});

describe('generateDemoVaultDocs wikilink resolution', () => {
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'demo-vault-docs-'));
  });

  afterEach(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  it('should resolve a wikilink by full path, then by the shortest path ending in its name', async () => {
    writeVaultFile('01 Feature.md', '[[A/Note]] [[Note]] [[Missing]]\n');
    writeVaultFile('A/Note.md', 'a');
    writeVaultFile('B/C/Note.md', 'c');
    writeVaultFile('D/Note.md', 'd');

    await generateDemoVaultDocs({
      basePath: BASE_PATH,
      contentDocsDirectory: join(folder, 'content'),
      publicDirectory: join(folder, 'public'),
      vaultDirectory: join(folder, 'vault')
    });

    expect(readOutput('guides/feature.md')).toContain('[Note](../../vault/a/note/) [Note](../../vault/a/note/) Missing');
  });

  it('should copy an attachment under _assets that a note embeds, but never publish a note or script there', async () => {
    writeVaultFile('01 Feature.md', '![Receipt](<_assets/attachments/receipt.png>) ![[photo.png]] [[Hidden note]]\n');
    writeVaultFile('_assets/attachments/receipt.png', 'png');
    writeVaultFile('_assets/images/photo.png', 'png');
    writeVaultFile('_assets/Hidden note.md', 'hidden');
    writeVaultFile('_assets/CodeScriptToolkit/demoSetup.ts', '');

    const result = await generateDemoVaultDocs({
      basePath: BASE_PATH,
      contentDocsDirectory: join(folder, 'content'),
      publicDirectory: join(folder, 'public'),
      vaultDirectory: join(folder, 'vault')
    });

    expect([...result.routes.keys()]).toEqual(['01 Feature.md']);
    expect(result.attachmentPaths).toEqual(['_assets/attachments/receipt.png', '_assets/images/photo.png']);
    expect(readOutput('guides/feature.md')).toContain(
      '![Receipt](/obsidian-sample/vault-files/_assets/attachments/receipt.png) ![](/obsidian-sample/vault-files/_assets/images/photo.png) Hidden note'
    );
    expect(readFileSync(join(folder, 'public', 'vault-files', '_assets', 'attachments', 'receipt.png'), 'utf-8')).toBe('png');
  });
});

describe('buildDemoVaultSidebar', () => {
  it('should list every note in a vault folder, nested by folder, with the folder page first', () => {
    const routes = planDemoVaultRoutes([
      '00 Start.md',
      '01 Feature.md',
      'README.md',
      '01 Where your code lives/10 Markdown links.md',
      '01 Where your code lives/04 Relative path.md',
      '01 Where your code lives/README.md',
      '01 Where your code lives/Deep/Index.md',
      '01 Where your code lives/Deep/Other.md',
      'Topics/!.md',
      'Topics/Central topic.md',
      '02 What you can load/11 ECMAScript modules.md'
    ], { basePath: BASE_PATH });

    expect(buildDemoVaultSidebar(routes)).toEqual([
      {
        collapsed: true,
        items: [
          { label: 'Overview', slug: 'vault/where-your-code-lives/readme' },
          { slug: 'vault/where-your-code-lives/relative-path' },
          { slug: 'vault/where-your-code-lives/markdown-links' },
          {
            collapsed: true,
            items: [
              { label: 'Overview', slug: 'vault/where-your-code-lives/deep' },
              { slug: 'vault/where-your-code-lives/deep/other' }
            ],
            label: 'Deep'
          }
        ],
        label: 'Where your code lives'
      },
      {
        collapsed: true,
        items: [{ slug: 'vault/what-you-can-load/ecmascript-modules' }],
        label: 'What you can load'
      },
      {
        collapsed: true,
        items: [{ label: 'Overview', slug: 'vault/topics' }, { slug: 'vault/topics/central-topic' }],
        label: 'Topics'
      }
    ]);
  });

  it('should list nothing when every note sits at the vault root', () => {
    expect(buildDemoVaultSidebar(planDemoVaultRoutes(['00 Start.md', '01 Feature.md'], { basePath: BASE_PATH }))).toEqual([]);
  });
});

describe('toRelativeUrl', () => {
  it('should write a URL relative to the page it appears on', () => {
    expect(toRelativeUrl('/site/', '/site/guides/a/')).toBe('./guides/a/');
    expect(toRelativeUrl('/site/guides/a/', '/site/guides/b/')).toBe('../b/');
    expect(toRelativeUrl('/site/guides/a/', '/site/')).toBe('../../');
    expect(toRelativeUrl('/site/guides/a/', '/site/guides/a/')).toBe('./');
    expect(toRelativeUrl('/site/vault/x/', '/site/vault-files/f.png')).toBe('../../vault-files/f.png');
  });
});
