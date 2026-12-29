/**
 * @file
 *
 * Verifies the conversion of a demo-vault note into a Starlight page.
 */

import dedent from 'dedent';
import {
  describe,
  expect,
  it
} from 'vitest';

import type {
  DemoVaultLinkTarget,
  DemoVaultNoteConversionContext
} from './demo-vault-docs-markdown.ts';

import {
  convertDemoVaultNote,
  convertMarkdownLines,
  findVaultOnlyText,
  getNoteTitleFromPath,
  readDemoVaultNoteSettings,
  resolveCodeBlockLanguage,
  toHeadingAnchor,
  toRouteSegment
} from './demo-vault-docs-markdown.ts';

const TARGETS = new Map<string, DemoVaultLinkTarget>([
  ['01 Feature.md', { kind: 'note', route: '../feature/' }],
  ['01 Feature', { kind: 'note', route: '../feature/' }],
  ['Central topic', { kind: 'note', route: '../topics/central-topic/' }],
  ['clip.mp4', { embedUrl: '/site/vault-files/clip.mp4', kind: 'attachment', url: '../vault-files/clip.mp4' }],
  ['image.png', { embedUrl: '/site/vault-files/image.png', kind: 'attachment', url: '../vault-files/image.png' }],
  ['LICENSE', { embedUrl: '/site/vault-files/LICENSE', kind: 'attachment', url: '../vault-files/LICENSE' }],
  ['scan.pdf', { embedUrl: '/site/vault-files/scan.pdf', kind: 'attachment', url: '../vault-files/scan.pdf' }],
  ['Topics/Central topic.md', { kind: 'note', route: '../topics/central-topic/' }],
  ['Topics/Central topic', { kind: 'note', route: '../topics/central-topic/' }]
]);

function convertBody(markdown: string): string {
  return convertMarkdownLines(markdown.split('\n'), makeContext()).join('\n');
}

function makeContext(overrides: Partial<DemoVaultNoteConversionContext> = {}): DemoVaultNoteConversionContext {
  return {
    notePath: '01 Feature.md',
    openVaultRoute: '../demo-vault/',
    resolveLink: (linkPath) => TARGETS.get(linkPath.replace(/^\.\//, '')) ?? null,
    ...overrides
  };
}

describe('convertDemoVaultNote', () => {
  it('should take the title from the first heading and drop the heading', () => {
    const page = convertDemoVaultNote({ sidebarOrder: 1, source: '# Backlink cache\n\nBody text.\n' }, makeContext());
    expect(page.title).toBe('Backlink cache');
    expect(page.tryMe).toBe(false);
    expect(page.markdown).toBe('---\ntitle: Backlink cache\nsidebar:\n  order: 1\n---\n\nBody text.\n');
  });

  it('should write the edit link given for the page, a URL or false', () => {
    const linked = convertDemoVaultNote({ editUrl: 'https://example.com/edit/Note.md', sidebarOrder: null, source: '# Note\n\nBody.\n' }, makeContext());
    expect(linked.markdown).toBe('---\ntitle: Note\neditUrl: https://example.com/edit/Note.md\n---\n\nBody.\n');
    const unlinked = convertDemoVaultNote({ editUrl: false, sidebarOrder: null, source: '# Note\n' }, makeContext());
    expect(unlinked.markdown).toContain('editUrl: false\n');
  });

  it('should take the title from the file name when the note has no heading outside code', () => {
    const page = convertDemoVaultNote({ sidebarOrder: null, source: '```md\n# Not a title\n```\n' }, makeContext({ notePath: 'Topics/03 Canvas map.md' }));
    expect(page.title).toBe('Canvas map');
    expect(page.markdown).toContain('# Not a title');
    expect(page.markdown).not.toContain('sidebar');
  });

  it('should keep looking for the heading after a fence that a longer marker closes', () => {
    const page = convertDemoVaultNote({ sidebarOrder: null, source: '```\ncode\n````\n# Title\n' }, makeContext());
    expect(page.title).toBe('Title');
  });

  it('should not take a heading for the title while a fence stays open', () => {
    const page = convertDemoVaultNote({ sidebarOrder: null, source: '```\n```ts\n# In code\n' }, makeContext());
    expect(page.title).toBe('Feature');
  });

  it('should show the try-me aside on a note with a code button, linking the open-vault page', () => {
    const page = convertDemoVaultNote({ sidebarOrder: null, source: '# Try\n\n```code-button\n---\ncaption: Run it\n---\nnoop();\n```\n' }, makeContext());
    expect(page.tryMe).toBe(true);
    expect(page.markdown).toContain(':::tip[Try this in Obsidian]');
    expect(page.markdown).toContain('[open the demo vault](../demo-vault/)');
    expect(page.markdown).toContain('```ts title="Button: Run it"\nnoop();\n```');
  });

  it('should treat a codescript-toolkit-button block as a code button', () => {
    const page = convertDemoVaultNote({ sidebarOrder: null, source: '# Try\n\n```codescript-toolkit-button\n---\ncaption: Run it\n---\nnoop();\n```\n' }, makeContext());
    expect(page.tryMe).toBe(true);
    expect(page.markdown).toContain('```ts title="Button: Run it"\nnoop();\n```');
    expect(findVaultOnlyText('```codescript-toolkit-button\nnoop();\n```')).toEqual([
      { kind: 'code-button', lineNumber: 1, text: '```codescript-toolkit-button' }
    ]);
  });

  it('should show the try-me aside without a link when there is no open-vault page', () => {
    const page = convertDemoVaultNote({ sidebarOrder: null, source: '```code-button\nnoop();\n```\n' }, makeContext({ openVaultRoute: null }));
    expect(page.markdown).toContain('its buttons run only there: open the demo vault and');
  });

  it('should follow the try-me flag in the frontmatter over the code buttons', () => {
    const forced = convertDemoVaultNote({ sidebarOrder: null, source: '---\nobsidian-dev-toolkit:\n  docs-site:\n    try-me: true\n---\nText.\n' }, makeContext());
    expect(forced.tryMe).toBe(true);
    const suppressed = convertDemoVaultNote({
      sidebarOrder: null,
      source: '---\nobsidian-dev-toolkit:\n  docs-site:\n    try-me: false\n---\n```code-button\nnoop();\n```\n'
    }, makeContext());
    expect(suppressed.tryMe).toBe(false);
  });

  it('should put the try-me aside in place of the first Try it section and drop every Try it section', () => {
    const page = convertDemoVaultNote({
      sidebarOrder: null,
      source: dedent`
        # Feature

        Intro.

        ## Try it

        \`\`\`code-button
        noop();
        \`\`\`

        \`\`\`md
        # Not a heading
        \`\`\`

        ### Step 2

        Press it.

        ## Settings

        Kept.

        ### Try it again

        Dropped.

        #### Deeper

        Dropped too.

        ### Notes

        Kept too.
      `
    }, makeContext());
    expect(page.tryMe).toBe(true);
    expect(page.markdown.split('---\n\n', 2)[1]).toBe(
      `${dedent`
        Intro.

        :::tip[Try this in Obsidian]
        This page is a note of the plugin's demo vault, and its buttons run only there: [open the demo vault](../demo-vault/) and open this note in Obsidian to try it.
        :::

        ## Settings

        Kept.

        ### Notes

        Kept too.
      `}\n`
    );
  });

  it('should make a note with a Try it section a try-me note, unless the frontmatter says otherwise', () => {
    expect(convertDemoVaultNote({ sidebarOrder: null, source: '## Try it\n\nDo it by hand.\n' }, makeContext()).markdown).toContain(':::tip[Try this in Obsidian]');
    const suppressed = convertDemoVaultNote({
      sidebarOrder: null,
      source: '---\nobsidian-dev-toolkit:\n  docs-site:\n    try-me: false\n---\nBefore.\n\n## Try it\n\nDo it by hand.\n'
    }, makeContext());
    expect(suppressed.tryMe).toBe(false);
    expect(suppressed.markdown).not.toContain('Do it by hand.');
    expect(suppressed.markdown).toContain('Before.');
  });

  it('should drop the vault-only parts and show the site-only blocks', () => {
    const page = convertDemoVaultNote({
      sidebarOrder: null,
      source: dedent`
        %% docs-site: vault-only %%
        Welcome to the demo vault.
        \`\`\`md
        %% docs-site: end %%
        \`\`\`
        %% docs-site: end %%
        %% docs-site: site-only
        Read [[01 Feature]] first.
        %%
        Shared.
        %% docs-site: other %%
        %% docs-site: site-only
        Unclosed site-only text.
      `
    }, makeContext());
    expect(page.markdown.split('---\n\n', 2)[1]).toBe('Read [Feature](../feature/) first.\nShared.\n\nUnclosed site-only text.\n');
  });

  it('should refuse a vault-only part that is never closed', () => {
    expect(() => convertDemoVaultNote({ sidebarOrder: null, source: '%% docs-site: vault-only %%\nText.\n' }, makeContext())).toThrow(
      'The demo-vault note 01 Feature.md opens a part with %% docs-site: vault-only %% and never closes it with %% docs-site: end %%.'
    );
  });

  it('should show the note properties as a YAML block, without the toolkit settings', () => {
    const page = convertDemoVaultNote({
      sidebarOrder: null,
      source: '---\naliases:\n  - Lit\nobsidian-dev-toolkit:\n  docs-site:\n    try-me: false\n---\nText.\n'
    }, makeContext());
    expect(page.markdown).toContain('```yaml title="Properties"\naliases:\n  - Lit\n```');
    expect(page.markdown).not.toContain('docs-site');
  });

  it('should show no properties block when the frontmatter holds only toolkit settings or is not a mapping', () => {
    const onlyToolkit = convertDemoVaultNote({ sidebarOrder: null, source: '---\nobsidian-dev-toolkit: {}\n---\nText.\n' }, makeContext());
    expect(onlyToolkit.markdown).not.toContain('Properties');
    const list = convertDemoVaultNote({ sidebarOrder: null, source: '---\n- a\n---\nText.\n' }, makeContext());
    expect(list.markdown).not.toContain('Properties');
  });
});

describe('readDemoVaultNoteSettings', () => {
  it('should publish a note and decide try-me by its buttons by default', () => {
    expect(readDemoVaultNoteSettings('Text.')).toEqual({ publish: true, tryMe: null });
    expect(readDemoVaultNoteSettings('---\nobsidian-dev-toolkit: 1\n---\n')).toEqual({ publish: true, tryMe: null });
  });

  it('should read publish and try-me', () => {
    expect(readDemoVaultNoteSettings('---\nobsidian-dev-toolkit:\n  docs-site:\n    publish: false\n    try-me: true\n---\n')).toEqual({
      publish: false,
      tryMe: true
    });
  });
});

describe('convertMarkdownLines', () => {
  it('should rewrite Markdown links to notes, keeping their text and heading anchors', () => {
    expect(convertBody('See [Central topic](<./Topics/Central topic.md>) and [it](Topics/Central%20topic.md#Some%20Heading).')).toBe(
      'See [Central topic](../topics/central-topic/) and [it](../topics/central-topic/#some-heading).'
    );
  });

  it('should drop a block anchor and keep the last heading of a nested one', () => {
    expect(convertBody('[a](<Topics/Central topic.md#^block>) [b](<Topics/Central topic.md#Top#Inner>)')).toBe(
      '[a](../topics/central-topic/) [b](../topics/central-topic/#inner)'
    );
  });

  it('should rewrite a link to a heading of the same note', () => {
    expect(convertBody('[Up](<#My Heading>) [[#Other heading]] [[#Other heading|there]] [Block](#^id) [[#^id]] end')).toBe(
      '[Up](#my-heading) [Other heading](#other-heading) [there](#other-heading) Block ^id end'
    );
  });

  it('should leave external, absolute and empty links alone', () => {
    const line = '[a](https://example.com) [b](/root/page) [c](//cdn.example.com/x) [d]() <https://githb.com>';
    expect(convertBody(line)).toBe(line);
  });

  it('should render an unresolved link or embed as its text', () => {
    // An embed left as written would be read by Astro as an image to import, and fail the build with ImageNotFound.
    expect(convertBody('[Gone](<Missing.md>) ![Gone](missing.png) ![](<../_assets/missing.png>) [[Missing]] ![[missing.png]]')).toBe(
      'Gone Gone  Missing missing.png'
    );
  });

  it('should embed an image whose alt text holds a code span', () => {
    expect(convertBody('![Hops kept by `--- async ---`](<./image.png>)')).toBe('![Hops kept by `--- async ---`](/site/vault-files/image.png)');
  });

  it('should rewrite wikilinks by name, with aliases and escaped brackets', () => {
    expect(convertBody('[[Central topic]] [[Topics/Central topic|the [topic]]] [[Ideas backlog]] [[Ideas backlog|idea]]')).toBe(
      String.raw`[Central topic](../topics/central-topic/) [the \[topic](../topics/central-topic/)] Ideas backlog idea`
    );
  });

  it('should turn a note embed into a link to its page', () => {
    expect(convertBody('![[Central topic]]')).toBe('[Central topic](../topics/central-topic/)');
  });

  it('should embed images, with alt text but never a width', () => {
    expect(convertBody('![[image.png]] ![[image.png|300]] ![[image.png|300x200]] ![[image.png|A chart]] ![Alt](image.png "Hover")')).toBe(
      '![](/site/vault-files/image.png) ![](/site/vault-files/image.png) ![](/site/vault-files/image.png) ![A chart](/site/vault-files/image.png) ![Alt](/site/vault-files/image.png "Hover")'
    );
  });

  it('should embed a video, and link any other embedded or linked attachment', () => {
    expect(convertBody('![[clip.mp4]] ![[scan.pdf]] [Scan](scan.pdf) [](scan.pdf) ![[LICENSE]]')).toBe(
      '<video controls src="/site/vault-files/clip.mp4"></video> [scan.pdf](../vault-files/scan.pdf) [Scan](../vault-files/scan.pdf) [scan.pdf](../vault-files/scan.pdf) [LICENSE](../vault-files/LICENSE)'
    );
  });

  it('should keep code spans verbatim, whatever their backtick count', () => {
    expect(convertBody('`[[Central topic]]` ``a ` [[Central topic]] `` ``` x `` y ``` `unclosed [[Central topic]]')).toBe(
      '`[[Central topic]]` ``a ` [[Central topic]] `` ``` x `` y ``` `unclosed [Central topic](../topics/central-topic/)'
    );
  });

  it('should resolve a link whose text is a code span, and keep a link written inside a code span as text', () => {
    expect(convertBody('See [`{{topic}}`](<./Topics/Central topic.md>) and `[a](Topics/Central topic.md)`.')).toBe(
      'See [`{{topic}}`](../topics/central-topic/) and `[a](Topics/Central topic.md)`.'
    );
  });

  it('should resolve a link whose text holds code spans among words, even one holding a closing bracket', () => {
    expect(convertBody('See [the `Recipes` folder note](<./Topics/Central topic.md>), [`a` and `b`](scan.pdf) and [the `a]b` span](scan.pdf).')).toBe(
      'See [the `Recipes` folder note](../topics/central-topic/), [`a` and `b`](../vault-files/scan.pdf) and [the `a]b` span](../vault-files/scan.pdf).'
    );
  });

  it('should keep a code span that opens in a link text and runs past it as code', () => {
    expect(convertBody('[x `a](scan.pdf)` and [unclosed ` tick](scan.pdf)')).toBe('[x `a](scan.pdf)` and [unclosed ` tick](../vault-files/scan.pdf)');
  });

  it('should resolve the destination of a link reference definition and keep its label and title', () => {
    expect(convertBody(dedent`
      | [\`topic\`][topic] | [scan][] |

      [topic]: <./Topics/Central topic.md#Some Heading>
        [scan]: scan.pdf "The scan"
      [self]: <#Local heading>
      [web]: https://example.com
      [missing]: <./Missing.md>
      [empty]: <>
      [rooted]: /docs/page/
      [block]: <#^block-1>
    `)).toBe(dedent`
      | [\`topic\`][topic] | [scan][] |

      [topic]: ../topics/central-topic/#some-heading
        [scan]: ../vault-files/scan.pdf "The scan"
      [self]: #local-heading
      [web]: https://example.com
      [missing]: <./Missing.md>
      [empty]: <>
      [rooted]: /docs/page/
      [block]: <#^block-1>
    `);
  });

  it('should skip a longer backtick run when looking for the closing one', () => {
    expect(convertBody('`a ``` b` [[Central topic]]')).toBe('`a ``` b` [Central topic](../topics/central-topic/)');
  });

  it('should remove comments, block ids and turn highlights into marks', () => {
    expect(convertBody('Keep %%hidden%% this ==marked== text ^block-1\n%%\nhidden block\n%%\nAfter')).toBe(
      'Keep  this <mark>marked</mark> text\nAfter'
    );
  });

  it('should keep a link with an undecodable destination as written', () => {
    expect(convertBody('[Bad](<Topics/Central%E0.md>)')).toBe('Bad');
  });

  it('should pass fenced code through untouched, including tildes and an unclosed fence', () => {
    expect(convertBody('~~~md\n[[Central topic]]\n```\n~~~\n  ```js info\n```still code\n```')).toBe(
      '~~~md\n[[Central topic]]\n```\n~~~\n  ```js info\n```still code\n```'
    );
    expect(convertBody('```\n[[Central topic]]')).toBe('```\n[[Central topic]]');
  });

  it('should render a code button with no caption or code, and one holding a fence', () => {
    expect(convertBody('```code-button\n```')).toBe('```ts title="Button: Run"\n```');
    expect(convertBody('```code-button\n---\ncaption: 1\n---\n```')).toBe('```ts title="Button: Run"\n```');
    expect(convertBody('````code-button\nconst a = `\n```\n`;\n````')).toBe('````ts title="Button: Run"\nconst a = `\n```\n`;\n````');
    expect(convertBody('```code-button\nnoop();')).toBe('```ts title="Button: Run"\nnoop();\n```');
  });

  it('should drop a code button that calls demoSetup.ts, and keep a list item button indented with its item', () => {
    expect(convertBody('Before\n```code-button\nawait require("/demoSetup.ts").resetDemo(app);\n```\nAfter')).toBe('Before\nAfter');
    expect(convertBody('1. Run:\n\n   ```code-button\n   ---\n   caption: Go\n   ---\n   noop();\n\n   done();\n   ```\n2. Next')).toBe(
      '1. Run:\n\n   ```ts title="Button: Go"\n   noop();\n\n   done();\n   ```\n2. Next'
    );
    expect(convertBody('   ```code-button\n  noop();\n   ```')).toBe('   ```ts title="Button: Run"\n   noop();\n   ```');
  });

  it('should drop the leading number from link text that is the linked note\'s file name', () => {
    expect(convertBody('[01 Feature](<./01 Feature.md>) [[01 Feature]] [[01 Feature#Use]] [Read 01 Feature](<./01%20Feature.md>)')).toBe(
      '[Feature](../feature/) [Feature](../feature/) [Feature](../feature/#use) [Read 01 Feature](../feature/)'
    );
  });

  it('should turn callouts into asides, with their title, and the type as the default title', () => {
    expect(convertBody('> [!NOTE] Honest [expectations]\n>\n> Body with [[Central topic]].\nAfter')).toBe(
      `${String.raw`:::note[Honest \[expectations\]]`}\n\nBody with [Central topic](../topics/central-topic/).\n:::\nAfter`
    );
    expect(convertBody('> [!warning]-\n> Careful.')).toBe(':::caution[Warning]\nCareful.\n:::');
    expect(convertBody('> [!unknown-type] Odd\n> Body')).toBe(':::note[Odd]\nBody\n:::');
  });

  it('should give an outer callout more colons than the one nested in it', () => {
    expect(convertBody('> [!tip] Outer\n> > [!bug] Inner\n> > Deep\n> Shallow')).toBe('::::tip[Outer]\n:::danger[Inner]\nDeep\n:::\nShallow\n::::');
  });

  it('should highlight a mapped code block language as its target, keeping the rest of the info string', () => {
    const context = makeContext({ codeBlockLanguages: { 'ad-*': 'md', 'advanced-metadata-cache': 'yaml' } });
    const lines = ['```advanced-metadata-cache title="Block"', 'a: 1', '```', '> [!note]', '> ~~~ad-note', '> **Hi**', '> ~~~', '```ts', 'x', '```', '```'];
    expect(convertMarkdownLines(lines, context).join('\n')).toBe(
      '```yaml title="Block"\na: 1\n```\n:::note[Note]\n~~~md\n**Hi**\n~~~\n:::\n```ts\nx\n```\n```'
    );
  });

  it('should map an unclosed fence too', () => {
    expect(convertMarkdownLines(['```dataview', 'LIST'], makeContext({ codeBlockLanguages: { dataview: 'sql' } }))).toEqual(['```sql', 'LIST']);
  });
});

describe('findVaultOnlyText', () => {
  it('should find a code-button fence, a demoSetup call and a welcome to the demo vault', () => {
    expect(findVaultOnlyText(dedent`
      Welcome to the [Sample](https://example.com/) demo vault.
      \`\`\`code-button
      await require('/demoSetup.ts').resetDemo(app);
      \`\`\`
      Run \`require("demoSetup")\` here.
    `)).toEqual([
      { kind: 'welcome', lineNumber: 1, text: 'Welcome to the [Sample](https://example.com/) demo vault.' },
      { kind: 'code-button', lineNumber: 2, text: '```code-button' },
      { kind: 'demo-setup-call', lineNumber: 3, text: 'await require(\'/demoSetup.ts\').resetDemo(app);' },
      { kind: 'demo-setup-call', lineNumber: 5, text: 'Run `require("demoSetup")` here.' }
    ]);
  });

  it('should leave code-button syntax shown inside another fence, welcome wording in code, and prose mentions alone', () => {
    expect(findVaultOnlyText(dedent`
      \`\`\`\`md
      \`\`\`code-button
      noop();
      \`\`\`
      \`\`\`\`
      The string \`Welcome to the demo vault\` is code.
      The vault's \`demoSetup.ts\` holds the shared button code.
      Open the demo vault to try it.
    `)).toEqual([]);
  });
});

describe('resolveCodeBlockLanguage', () => {
  it('should prefer an exact key, then the longest matching pattern, else keep the language', () => {
    const languages = { 'ad-*': 'md', 'ad-note': 'txt', 'ad-x*': 'yaml', 'constructor': 'js' };
    expect(resolveCodeBlockLanguage('ad-note', languages)).toBe('txt');
    expect(resolveCodeBlockLanguage('ad-xyz', languages)).toBe('yaml');
    expect(resolveCodeBlockLanguage('ad-tip', languages)).toBe('md');
    expect(resolveCodeBlockLanguage('ts', languages)).toBe('ts');
    expect(resolveCodeBlockLanguage('toString', languages)).toBe('toString');
    expect(resolveCodeBlockLanguage('', { '*': 'md' })).toBe('');
    expect(resolveCodeBlockLanguage('ts', undefined)).toBe('ts');
  });
});

describe('getNoteTitleFromPath', () => {
  it('should drop the folders, the extension and a leading number', () => {
    expect(getNoteTitleFromPath('Topics/05 Name index.md')).toBe('Name index');
    expect(getNoteTitleFromPath('00.md')).toBe('00');
    expect(getNoteTitleFromPath('12 .md')).toBe('12 ');
  });
});

describe('toHeadingAnchor', () => {
  it('should slug a heading as Starlight does', () => {
    expect(toHeadingAnchor('The `[[` autocomplete, if you want it')).toBe('the--autocomplete-if-you-want-it');
  });
});

describe('toRouteSegment', () => {
  it('should slug a name without its leading number, keeping the number when nothing else is left', () => {
    expect(toRouteSegment('02 Fast, safe, and original backlinks')).toBe('fast-safe-and-original-backlinks');
    expect(toRouteSegment('01 !!!')).toBe('01-');
  });
});
