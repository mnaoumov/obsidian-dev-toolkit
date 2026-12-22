/**
 * @file
 *
 * Unit tests for `readme-skeleton.ts`: a failing and a passing fixture for each finding.
 */

import {
  describe,
  expect,
  it
} from 'vitest';

import {
  docsSiteRoot,
  FILM_GIF_LIMIT_BYTES,
  filmMarkup,
  isMigratedReadme,
  judgeDemoFilms,
  judgeReadmeSkeleton
} from './readme-skeleton.ts';

const REPO = 'mnaoumov/obsidian-sample';
const SITE = 'https://mnaoumov.dev/obsidian-sample/';
const FILM = filmMarkup(REPO, 'main-flow', 'Run Do the thing, and the thing is done', '600');
const CONTEXT = { pluginId: 'sample', repo: REPO, requiresDebuggingEntry: true };

/**
 * The passing fixture: a README in the four-audience shape.
 */
const GOOD = [
  '# Sample',
  '',
  '[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00)](https://www.buymeacoffee.com/mnaoumov)',
  '',
  'Does the thing in one command, so the vault stays tidy.',
  '',
  '<!-- markdownlint-disable MD033 -->',
  '',
  FILM,
  '',
  '<!-- markdownlint-enable MD033 -->',
  '',
  '- Does the thing.',
  '- Undoes the thing.',
  '- Remembers the thing.',
  '',
  '## Quick start',
  '',
  '1. Install the plugin from [the official Community Plugins repository](https://community.obsidian.md/plugins/sample).',
  '2. Run the `Sample: Do the thing` command.',
  '',
  'Then try it with the demo vault:',
  '',
  `1. [Browsing it online](${SITE}), with nothing installed.`,
  '2. Running the `Sample: Open demo vault` command, on desktop.',
  '3. Downloading `sample-demo-vault.zip` from the [Releases](https://github.com/mnaoumov/obsidian-sample/releases).',
  '',
  '## Feature tour',
  '',
  '### Doing the thing',
  '',
  'The command does the thing. It works on every note.',
  '',
  '<img src="images/screenshots/screenshot-desktop-1.png" alt="The thing, done" width="600">',
  '',
  `More: [Doing the thing](${SITE}guides/doing-the-thing/)`,
  '',
  '## Documentation',
  '',
  `- [Full documentation](${SITE})`,
  '- [Debugging](https://mnaoumov.dev/obsidian-lib/guides/debugging/): debug messages for this plugin (id: `sample`) are hidden by default.',
  '- [Changelog](https://github.com/mnaoumov/obsidian-sample/blob/HEAD/CHANGELOG.md)',
  '',
  '## See also',
  '',
  '[My other Obsidian resources](https://mnaoumov.dev/obsidian/)',
  '',
  '## Support',
  '',
  '## License',
  ''
].join('\n');

const FILES = new Map([['main-flow.gif', 182_049], ['main-flow.mp4', 109_000], ['main-flow.png', 80_000]]);

describe('isMigratedReadme', () => {
  it('reads a ## Quick start section as the new shape', () => {
    expect(isMigratedReadme(GOOD)).toBe(true);
    expect(isMigratedReadme('# Sample\n\n## Demo vault\n')).toBe(false);
    expect(isMigratedReadme(null)).toBe(false);
  });
});

describe('docsSiteRoot', () => {
  it('names the site by the repo name', () => {
    expect(docsSiteRoot(REPO)).toBe(SITE);
  });
});

describe('judgeReadmeSkeleton', () => {
  it('passes the four-audience fixture', () => {
    expect(judgeReadmeSkeleton(GOOD, CONTEXT)).toEqual([]);
  });

  it('passes a rebranding blockquote and optional sections in place', () => {
    const readme = GOOD.replace('# Sample\n', '# Sample\n\n> Formerly known as Old Sample.\n').replace('## Support', '## Rebranding\n\nIt was renamed.\n\n## Support');
    expect(judgeReadmeSkeleton(readme, CONTEXT)).toEqual([]);
  });

  it('fails a fold with features before the picture and too few of them', () => {
    const readme = GOOD.replace('- Remembers the thing.\n', '').replace(`${FILM}\n`, '').replace('## Quick start', () => `${FILM}\n\n## Quick start`);
    expect(judgeReadmeSkeleton(readme, CONTEXT)).toEqual(['the key features list has 2 items; the skeleton wants 3 to 5', 'the key features come before the hero picture']);
  });

  it('fails a description over one line and a missing picture', () => {
    const readme = GOOD.replace('so the vault stays tidy.', 'so the vault stays tidy.\nAnd more.').replace(`${FILM}\n`, '');
    expect(judgeReadmeSkeleton(readme, CONTEXT)).toEqual(['the description under the badge line is more than one line', 'no hero film or screenshot above the first ## section']);
  });

  it('fails legacy sections, a missing section and the wrong order', () => {
    const readme = GOOD.replace('## Documentation', '## Installation\n\nx\n\n## Documentation').replace('## See also', '## Moved').replace('## Quick start', '## Feature tour placeholder');
    const findings = judgeReadmeSkeleton(readme, CONTEXT);
    expect(findings).toContain('sections the skeleton does not have: ## Feature tour placeholder, ## Installation, ## Moved');
    expect(findings).toContain('missing sections: ## Quick start, ## See also');
  });

  it('fails sections out of order', () => {
    const readme = GOOD.replace('## Feature tour', '## Feature tour-tmp').replace('## Documentation', '## Feature tour').replace('## Feature tour-tmp', '## Documentation');
    expect(judgeReadmeSkeleton(readme, CONTEXT)).toContain('sections out of order: Quick start, Documentation, Feature tour, See also, Support, License; the skeleton\'s order is Quick start, Feature tour, Documentation, See also, Support, License');
  });

  it('fails a quick start without steps, the site or the download', () => {
    const readme = GOOD.replace('2. Run the `Sample: Do the thing` command.\n', '').replace(`[Browsing it online](${SITE})`, 'Browsing it online').replace('sample-demo-vault.zip', 'demo-vault.zip');
    expect(judgeReadmeSkeleton(readme, CONTEXT)).toEqual([
      '## Quick start has 1 steps; the skeleton wants 2 or 3',
      `## Quick start does not offer the demo vault online at ${SITE}`,
      '## Quick start does not offer the sample-demo-vault.zip download'
    ]);
  });

  it('fails a feature tour entry over the caps', () => {
    const readme = GOOD.replace('It works on every note.', 'It works on every note. It is fast. It is safe.').replace('width="600">\n', 'width="600">\n\n![Second](images/second.png)\n').replace(`More: [Doing the thing](${SITE}guides/doing-the-thing/)`, '');
    expect(judgeReadmeSkeleton(readme, CONTEXT)).toEqual([
      '### Doing the thing has 4 sentences; the skeleton allows 3',
      '### Doing the thing shows 2 pictures; the skeleton allows one',
      '### Doing the thing has no "More:" line linking its docs page'
    ]);
  });

  it('fails a feature tour with more than five features', () => {
    const extra = Array.from({ length: 5 }, (_, index) => `### Extra ${String(index)}\n\nOne.\n\nMore: [x](${SITE}x/)\n`).join('\n');
    expect(judgeReadmeSkeleton(GOOD.replace('## Documentation', () => `${extra}\n## Documentation`), CONTEXT)).toEqual(['## Feature tour has 6 ### features; the skeleton allows 1 to 5']);
  });

  it('fails a Documentation list with a relative link, no site link and no debugging entry', () => {
    const readme = GOOD.replace(`- [Full documentation](${SITE})`, '- [Changelog](./CHANGELOG.md)').replace(/- \[Debugging\].*\n/u, '');
    expect(judgeReadmeSkeleton(readme, CONTEXT)).toEqual([
      '## Documentation entry is not an absolute https link: - [Changelog](./CHANGELOG.md)',
      `## Documentation does not link the docs site ${SITE}`,
      '## Documentation has no Debugging entry naming the id `sample` and linking https://mnaoumov.dev/obsidian-lib/guides/debugging/'
    ]);
    expect(judgeReadmeSkeleton(readme.replace('- [Changelog](./CHANGELOG.md)', () => `- [Docs](${SITE})`), { ...CONTEXT, requiresDebuggingEntry: false })).toEqual([]);
  });

  describe('with hasDocsSite: false', () => {
    const START_NOTE = 'https://github.com/mnaoumov/obsidian-sample/blob/HEAD/demo-vault/00%20Start.md';
    const NO_SITE = { ...CONTEXT, hasDocsSite: false };
    const WITHOUT_SITE = GOOD.replace(`[Browsing it online](${SITE})`, () => `[Browsing it online](${START_NOTE})`).replace(`- [Full documentation](${SITE})`, () => `- [Full documentation](${START_NOTE})`);

    it('passes a README that links the demo vault on GitHub and no docs site', () => {
      expect(judgeReadmeSkeleton(WITHOUT_SITE, NO_SITE)).toEqual([]);
    });

    it('still reports both docs-site findings by default', () => {
      expect(judgeReadmeSkeleton(WITHOUT_SITE, CONTEXT)).toEqual([
        `## Quick start does not offer the demo vault online at ${SITE}`,
        `## Documentation does not link the docs site ${SITE}`
      ]);
    });

    it('fails a quick start with no online demo vault link, the download and the Releases link not counting', () => {
      const finding = '## Quick start does not offer the demo vault online: no absolute https link into its demo-vault/ folder';
      expect(judgeReadmeSkeleton(WITHOUT_SITE.replace(`[Browsing it online](${START_NOTE})`, 'Browsing it online'), NO_SITE)).toEqual([finding]);
      expect(judgeReadmeSkeleton(WITHOUT_SITE.replace(START_NOTE, 'https://github.com/mnaoumov/obsidian-sample/releases/latest/download/demo-vault/sample-demo-vault.zip'), NO_SITE)).toEqual([finding]);
      expect(judgeReadmeSkeleton(WITHOUT_SITE.replace(START_NOTE, './demo-vault/00%20Start.md'), NO_SITE)).toEqual([finding]);
    });

    it('still fails a Documentation entry that is not an absolute https link', () => {
      expect(judgeReadmeSkeleton(WITHOUT_SITE.replace(`- [Full documentation](${START_NOTE})`, '- [Full documentation](./demo-vault/00%20Start.md)'), NO_SITE)).toEqual([
        '## Documentation entry is not an absolute https link: - [Full documentation](./demo-vault/00%20Start.md)'
      ]);
    });
  });

  it('fails a Documentation section with no list', () => {
    expect(judgeReadmeSkeleton(GOOD.replace(/## Documentation\n\n(?:- .*\n)+/u, '## Documentation\n\nSee the site.\n'), CONTEXT)).toEqual(['## Documentation holds no list of links']);
  });

  it('fails a Documentation entry with no link', () => {
    expect(judgeReadmeSkeleton(GOOD.replace(`- [Full documentation](${SITE})`, () => `- [Full documentation](${SITE})\n- Ask in the forum.`), CONTEXT)).toEqual([
      '## Documentation entry is not an absolute https link: - Ask in the forum.'
    ]);
  });

  it('fails a README with a title and nothing else', () => {
    expect(judgeReadmeSkeleton('# Sample', CONTEXT)).toEqual([
      'no one-line description under the badge line',
      'no hero film or screenshot above the first ## section',
      'no list of 3 to 5 key features above the first ## section',
      'missing sections: ## Quick start, ## Feature tour, ## Documentation, ## See also, ## Support, ## License'
    ]);
  });

  it('fails a hero picture above the description', () => {
    const readme = GOOD.replace(`${FILM}\n`, '').replace('Does the thing in one command', () => `${FILM}\n\nDoes the thing in one command`);
    expect(judgeReadmeSkeleton(readme, CONTEXT)).toEqual(['the hero picture comes before the description']);
  });

  it('fails a quick start with no numbered steps', () => {
    const readme = GOOD.replaceAll(/^\d\. /gmu, '- ');
    expect(judgeReadmeSkeleton(readme, CONTEXT)).toEqual(['## Quick start has 0 steps; the skeleton wants 2 or 3']);
  });

  it('reads a heading inside a fenced block as code, not as a section', () => {
    const readme = GOOD.replace('## Support\n', '## Support\n\n```markdown\n## Not a section\n```\n');
    expect(judgeReadmeSkeleton(readme, CONTEXT)).toEqual([]);
  });
});

describe('judgeReadmeSkeleton for a renamed plugin', () => {
  const RENAMED_CONTEXT = { ...CONTEXT, pluginName: 'Advanced Sample' };
  const NOTICE = '> formerly known as `Sample`, see [Rebranding](#rebranding) section for more details';
  const DESCRIPTION = 'Does the thing in one command, so the vault stays tidy.\n';
  const RENAMED = GOOD
    .replace(DESCRIPTION, () => `${DESCRIPTION}\n${NOTICE}\n`)
    .replace('## Support', '## Rebranding\n\nThis plugin was formerly known as `Sample`.\n\nThe previous id `sample` is still used internally.\n\n## Support');

  it('passes the notice under the description and the section', () => {
    expect(judgeReadmeSkeleton(RENAMED, RENAMED_CONTEXT)).toEqual([]);
  });

  it('asks nothing of a plugin whose id matches its name, a leading obsidian- aside', () => {
    expect(judgeReadmeSkeleton(GOOD, { ...CONTEXT, pluginName: 'Sample' })).toEqual([]);
    const readme = GOOD.replace('`sample`', '`obsidian-sample`').replace('sample-demo-vault.zip', 'obsidian-sample-demo-vault.zip');
    expect(judgeReadmeSkeleton(readme, { ...CONTEXT, pluginId: 'obsidian-sample', pluginName: 'Sample' })).toEqual([]);
  });

  it('fails a README with neither the notice nor the section', () => {
    expect(judgeReadmeSkeleton(GOOD, RENAMED_CONTEXT)).toEqual([
      'the plugin was renamed (its id is `sample`), so the line under the description must be: > formerly known as `<old name>`, see [Rebranding](#rebranding) section for more details',
      'the plugin was renamed, so the README needs a ## Rebranding section between ## See also and ## Support'
    ]);
  });

  it('fails a notice in other words, and one with no section', () => {
    const readme = RENAMED.replace(NOTICE, 'Formerly named `Sample`: the plugin id stays the same.');
    expect(judgeReadmeSkeleton(readme, RENAMED_CONTEXT)).toEqual([expect.stringContaining('the line under the description must be')]);
    const noSection = GOOD.replace(DESCRIPTION, () => `${DESCRIPTION}\n${NOTICE}\n`);
    expect(judgeReadmeSkeleton(noSection, RENAMED_CONTEXT)).toEqual([expect.stringContaining('needs a ## Rebranding section')]);
  });

  it('fails a notice above the description', () => {
    const readme = RENAMED.replace(`\n${NOTICE}\n`, '').replace('# Sample\n', () => `# Sample\n\n${NOTICE}\n`);
    expect(judgeReadmeSkeleton(readme, RENAMED_CONTEXT)).toEqual(['the "formerly known as" line is not directly under the description']);
  });

  it('fails a section that names neither the same old name nor the id', () => {
    const readme = RENAMED.replace('This plugin was formerly known as `Sample`.', 'It was renamed.').replace('previous id `sample`', 'old id');
    expect(judgeReadmeSkeleton(readme, RENAMED_CONTEXT)).toEqual([
      '## Rebranding does not say: This plugin was formerly known as `Sample`.',
      '## Rebranding does not say that the previous id `sample` is still used'
    ]);
  });
});

describe('judgeDemoFilms', () => {
  it('passes the exact markup with all three files under the limit', () => {
    expect(judgeDemoFilms(GOOD, REPO, FILES)).toEqual([]);
    expect(judgeDemoFilms('# No film\n', REPO, null)).toEqual([]);
    expect(judgeDemoFilms(null, REPO, null)).toEqual([]);
  });

  it('fails markup that differs from the demo-film markup', () => {
    const readme = GOOD.replace(FILM, '<img src="images/films/main-flow.gif" alt="x" width="600">');
    expect(judgeDemoFilms(readme, REPO, FILES)).toEqual([`the main-flow film line is not the demo-film markup; write: ${filmMarkup(REPO, 'main-flow', '<what happens, as one sentence>', '600')}`]);
  });

  it('fails a third width and an alt that says nothing', () => {
    const readme = GOOD.replace(FILM, () => filmMarkup(REPO, 'main-flow', 'Demo', '700'));
    expect(judgeDemoFilms(readme, REPO, FILES)).toEqual(['the main-flow film is shown at width 700; the markup allows 600 (desktop) or 580 (phone)', 'the main-flow film\'s alt text does not say what happens in it']);
  });

  it('fails missing files and a GIF over 2 MB', () => {
    expect(judgeDemoFilms(GOOD, REPO, new Map([['main-flow.gif', FILM_GIF_LIMIT_BYTES + 1]]))).toEqual([
      'images/films/main-flow.mp4 is missing on the default branch',
      'images/films/main-flow.png is missing on the default branch',
      'images/films/main-flow.gif is 2048 KB, over the 2048 KB limit'
    ]);
    expect(judgeDemoFilms(GOOD, REPO, null)).toHaveLength(3);
  });
});
