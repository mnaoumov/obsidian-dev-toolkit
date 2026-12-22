/**
 * @file
 *
 * The four-audience plugin README skeleton and its demo films, checked from the README text alone, plus the
 * `images/films/` listing for the films. The `markdownlint` rule `plugin-readme-shape` runs both on a plugin's
 * repository-root `README.md`.
 *
 * A copy of these checks also runs daily, outside this package, over every repository of this package's author; keep
 * the two in step. The guide is the Plugin README shape section of `docs/src/content/docs/guides/getting-started.md`.
 *
 * A plugin README counts as migrated once it has a `## Quick start` section. `judgeReadmeSkeleton` is asked only about a
 * migrated README; the `plugin-readme-shape` rule reports one with no such section as a whole.
 */

/**
 * The largest GIF a demo film may be, in KB: `encode-demo-films --fail-kb=2048`.
 */
export const FILM_GIF_LIMIT_KB = 2048;

const BYTES_PER_KB = 1024;

/**
 * `FILM_GIF_LIMIT_KB` in bytes.
 */
export const FILM_GIF_LIMIT_BYTES = FILM_GIF_LIMIT_KB * BYTES_PER_KB;

/**
 * The `##` sections of a migrated plugin README, in order. `Rebranding` and `Attributions` are optional.
 */
export const SKELETON_SECTIONS: readonly string[] = ['Quick start', 'Feature tour', 'Documentation', 'See also', 'Rebranding', 'Attributions', 'Support', 'License'];

const OPTIONAL_SECTIONS: ReadonlySet<string> = new Set(['Attributions', 'Rebranding']);
const FILM_WIDTHS: ReadonlySet<string> = new Set(['580', '600']);
const MAX_FEATURE_TOUR_ENTRIES = 5;
const MAX_FEATURE_TOUR_SENTENCES = 3;
const MAX_QUICK_START_STEPS = 3;
const MAX_TOP_FEATURES = 5;
const MIN_QUICK_START_STEPS = 2;
const MIN_TOP_FEATURES = 3;
const REBRANDING_NOTICE_REGEXP = /^> formerly known as (?<oldName>`[^`]+`), see \[Rebranding\]\(#rebranding\) section for more details$/u;

/**
 * What the skeleton check needs to know about the plugin besides its README.
 */
export interface SkeletonContext {
  /**
   * Whether the plugin has a docs site at `https://mnaoumov.dev/<repo name>/`. Default `true`. When `false`, the Documentation
   * list need not link the site, and the Quick start offers the demo vault online through any absolute https link into
   * the repository's `demo-vault/` folder (its start note on `GitHub`, say) instead; a `.zip` download does not count.
   */
  readonly hasDocsSite?: boolean;
  /**
   * The plugin's `manifest.json` id.
   */
  readonly pluginId: string;
  /**
   * The plugin's `manifest.json` name. A name whose kebab-case form is not the id (a leading `obsidian-` in the id
   * aside) marks a renamed plugin, whose README must carry the "formerly known as" line and the `## Rebranding`
   * section. Without a name neither is checked.
   */
  readonly pluginName?: string | undefined;
  /**
   * `<owner>/<repo>`.
   */
  readonly repo: string;
  /**
   * Whether the Documentation list must carry the debugging entry: false only for a plugin exempt from it, such as
   * a debugging plugin whose own README is the debugging guide.
   */
  readonly requiresDebuggingEntry: boolean;
}

interface Section {
  readonly body: string[];
  readonly title: string;
}

/**
 * The plugin's docs site root, `https://mnaoumov.dev/<repo name>/`.
 *
 * @param repo - `<owner>/<repo>`.
 * @returns The site root URL, with a trailing slash.
 */
export function docsSiteRoot(repo: string): string {
  return `https://mnaoumov.dev/${repo.slice(repo.indexOf('/') + 1)}/`;
}

/**
 * The exact demo-film line, for one film name, alt text and width.
 *
 * @param repo - `<owner>/<repo>`.
 * @param name - The film name, the file name in `images/films/` without its extension.
 * @param alt - The alt text: what happens in the film, as one sentence.
 * @param width - The display width, `600` for a desktop film or `580` for a phone film.
 * @returns The film line.
 */
export function filmMarkup(repo: string, name: string, alt: string, width: string): string {
  return `<a href="https://github.com/${repo}/blob/HEAD/images/films/${name}.mp4"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/${repo}/HEAD/images/films/${name}.png"><img src="images/films/${name}.gif" alt="${alt}" width="${width}"></picture></a>`;
}

/**
 * Whether a README is in the four-audience shape: it has a `## Quick start` section.
 *
 * @param readme - The README text, `null` when there is none.
 * @returns Whether the README has a `## Quick start` section.
 */
export function isMigratedReadme(readme: null | string): boolean {
  return readme !== null && /^##\s+Quick start\s*$/mu.test(readme);
}

/**
 * What is wrong with the demo films a README shows: each line naming `images/films/<name>.gif` must be
 * the exact markup, with an alt that says what happens, and the GIF, MP4 and poster must exist with the GIF at most
 * `FILM_GIF_LIMIT_BYTES`. `filmFiles` maps each file name in `images/films/` to its size, `null` when the folder is
 * missing. A README with no film has nothing wrong.
 *
 * @param readme - The README text, `null` when there is none.
 * @param repo - `<owner>/<repo>`.
 * @param filmFiles - Each file name in `images/films/` with its size in bytes, `null` when the folder is missing.
 * @returns One message per finding.
 */
export function judgeDemoFilms(readme: null | string, repo: string, filmFiles: null | ReadonlyMap<string, number>): string[] {
  if (readme === null) {
    return [];
  }
  const findings: string[] = [];
  const names = new Set<string>();
  for (const line of splitLines(readme)) {
    const name = /images\/films\/(?<name>[^"/)\s]+)\.gif/u.exec(line)?.groups?.['name'];
    if (name === undefined) {
      continue;
    }

    names.add(name);
    findings.push(...judgeFilmLine(line, repo, name));
  }
  for (const name of names) {
    findings.push(...judgeFilmFiles(name, filmFiles));
  }
  return findings;
}

/**
 * What a migrated plugin README lacks against the skeleton: the fold (description, picture, 3 to 5 features), a
 * renamed plugin's rebranding notice, the section order, the quick start, the feature tour caps and the Documentation list.
 *
 * @param readme - The README text.
 * @param context - The plugin id and name, repository and debugging-entry requirement.
 * @returns One message per finding.
 */
export function judgeReadmeSkeleton(readme: string, context: SkeletonContext): string[] {
  const lines = splitLines(readme);
  const firstSection = lines.findIndex((line) => /^##\s/u.test(line));
  const top = firstSection === -1 ? lines : lines.slice(0, firstSection);
  const sections = readSections(firstSection === -1 ? [] : lines.slice(firstSection));
  return [
    ...judgeFold(top),
    ...judgeRebranding(top, sections.find((section) => section.title === 'Rebranding'), context),
    ...judgeSectionOrder(sections),
    ...judgeQuickStart(sections.find((section) => section.title === 'Quick start'), context),
    ...judgeFeatureTour(sections.find((section) => section.title === 'Feature tour')),
    ...judgeDocumentation(sections.find((section) => section.title === 'Documentation'), context)
  ];
}

function countSentences(text: string): number {
  return text.split(/[.!?](?:\s|$)/u).filter((sentence) => /\p{L}/u.test(sentence)).length;
}

function findDescriptionBlock(blocks: readonly string[][]): null | string[] {
  // A block is never empty, so a pattern anchored at the start of its joined text reads its first line.
  return blocks.find((block) => {
    const text = block.join('\n');
    return !/^#\s/u.test(text) && !/^\s*>/u.test(text) && !text.includes('img.shields.io') && !isPicture(text) && !isListItem(text);
  }) ?? null;
}

function hasOnlineDemoVaultLink(text: string): boolean {
  return Array.from(text.matchAll(/\]\(https:\/\/[^)\s]+\)/gu), ([link]) => link.slice(']('.length, -')'.length))
    .some((url) => url.includes('/demo-vault/') && !/\.zip(?:[?#]|$)/iu.test(url));
}

function isListItem(line: string): boolean {
  return /^\s*(?:[-*]|\d+\.)\s+\S/u.test(line);
}

function isPicture(text: string): boolean {
  return /<img\b|!\[[^\]]*\]\(/iu.test(text) && !/shields\.io|buymeacoffee\.com/iu.test(text);
}

function isRenamed(pluginId: string, pluginName: string): boolean {
  return pluginId.replace(/^obsidian-/u, '') !== pluginName.toLowerCase().replaceAll(/[^a-z0-9]+/gu, '-').replaceAll(/^-|-$/gu, '');
}

function judgeDocumentation(section: Section | undefined, context: SkeletonContext): string[] {
  if (section === undefined) {
    return [];
  }
  const findings: string[] = [];
  const items = section.body.filter((line) => isListItem(line));
  if (items.length === 0) {
    return ['## Documentation holds no list of links'];
  }
  for (const item of items) {
    const urls = item.match(/\]\([^)\s]+\)/gu)?.map((link) => link.slice('])'.length, -')'.length)) ?? [];
    if (urls.length === 0 || urls.some((url) => !url.startsWith('https://'))) {
      findings.push(`## Documentation entry is not an absolute https link: ${item.trim()}`);
    }
  }
  const site = docsSiteRoot(context.repo);
  if ((context.hasDocsSite ?? true) && items.every((item) => !item.includes(`](${site}`))) {
    findings.push(`## Documentation does not link the docs site ${site}`);
  }
  if (context.requiresDebuggingEntry && items.every((item) => !(item.includes(`\`${context.pluginId}\``) && item.includes('https://mnaoumov.dev/obsidian-lib/guides/debugging/')))) {
    findings.push(`## Documentation has no Debugging entry naming the id \`${context.pluginId}\` and linking https://mnaoumov.dev/obsidian-lib/guides/debugging/`);
  }
  return findings;
}

function judgeFeatureTour(section: Section | undefined): string[] {
  if (section === undefined) {
    return [];
  }
  const entries = readSubsections(section.body);
  const findings: string[] = [];
  if (entries.length === 0 || entries.length > MAX_FEATURE_TOUR_ENTRIES) {
    findings.push(`## Feature tour has ${String(entries.length)} ### features; the skeleton allows 1 to ${String(MAX_FEATURE_TOUR_ENTRIES)}`);
  }
  for (const entry of entries) {
    const prose = entry.body.filter((line) => line.trim() !== '' && !isPicture(line) && !/^\s*More:/u.test(line) && !/^\s*<!--/u.test(line)).join(' ');
    const sentences = countSentences(prose.replaceAll(/`[^`]*`/gu, 'code').replaceAll(/\]\([^)]*\)/gu, ']'));
    if (sentences > MAX_FEATURE_TOUR_SENTENCES) {
      findings.push(`### ${entry.title} has ${String(sentences)} sentences; the skeleton allows ${String(MAX_FEATURE_TOUR_SENTENCES)}`);
    }
    const pictures = entry.body.join('\n').match(/<img\b|!\[[^\]]*\]\(/giu)?.length ?? 0;
    if (pictures > 1) {
      findings.push(`### ${entry.title} shows ${String(pictures)} pictures; the skeleton allows one`);
    }
    if (entry.body.every((line) => !/^\s*More:.*\]\(https:\/\//u.test(line))) {
      findings.push(`### ${entry.title} has no "More:" line linking its docs page`);
    }
  }
  return findings;
}

function judgeFilmFiles(name: string, filmFiles: null | ReadonlyMap<string, number>): string[] {
  const findings = ['gif', 'mp4', 'png'].filter((extension) => filmFiles?.has(`${name}.${extension}`) !== true).map((extension) => `images/films/${name}.${extension} is missing on the default branch`);
  const gifSize = filmFiles?.get(`${name}.gif`);
  if (gifSize !== undefined && gifSize > FILM_GIF_LIMIT_BYTES) {
    findings.push(`images/films/${name}.gif is ${String(Math.round(gifSize / BYTES_PER_KB))} KB, over the ${String(FILM_GIF_LIMIT_KB)} KB limit`);
  }
  return findings;
}

function judgeFilmLine(line: string, repo: string, name: string): string[] {
  const match = /\balt="(?<alt>[^"]*)" width="(?<width>\d+)"/u.exec(line);
  const alt = match?.groups?.['alt'] ?? '';
  const width = match?.groups?.['width'] ?? '';
  if (match === null || line.trim() !== filmMarkup(repo, name, alt, width)) {
    return [`the ${name} film line is not the demo-film markup; write: ${filmMarkup(repo, name, '<what happens, as one sentence>', '600')}`];
  }
  const findings: string[] = [];
  if (!FILM_WIDTHS.has(width)) {
    findings.push(`the ${name} film is shown at width ${width}; the markup allows 600 (desktop) or 580 (phone)`);
  }
  if (alt.trim() === '' || /^demo$/iu.test(alt.trim())) {
    findings.push(`the ${name} film's alt text does not say what happens in it`);
  }
  return findings;
}

function judgeFold(top: readonly string[]): string[] {
  const blocks = readFoldBlocks(top);
  const descriptionBlock = findDescriptionBlock(blocks);
  const description = descriptionBlock === null ? -1 : blocks.indexOf(descriptionBlock);
  const picture = blocks.findIndex((block) => isPicture(block.join(' ')));
  const featuresBlock = blocks.find((block) => block.every((line) => isListItem(line)));
  const features = featuresBlock === undefined ? -1 : blocks.indexOf(featuresBlock);
  const findings: string[] = [];
  if (descriptionBlock === null) {
    findings.push('no one-line description under the badge line');
  } else if (descriptionBlock.length > 1) {
    findings.push('the description under the badge line is more than one line');
  }
  if (picture === -1) {
    findings.push('no hero film or screenshot above the first ## section');
  } else if (description !== -1 && picture < description) {
    findings.push('the hero picture comes before the description');
  }
  if (featuresBlock === undefined) {
    findings.push(`no list of ${String(MIN_TOP_FEATURES)} to ${String(MAX_TOP_FEATURES)} key features above the first ## section`);
  } else {
    const count = featuresBlock.length;
    if (count < MIN_TOP_FEATURES || count > MAX_TOP_FEATURES) {
      findings.push(`the key features list has ${String(count)} items; the skeleton wants ${String(MIN_TOP_FEATURES)} to ${String(MAX_TOP_FEATURES)}`);
    }
    if (picture !== -1 && features < picture) {
      findings.push('the key features come before the hero picture');
    }
  }
  return findings;
}

function judgeQuickStart(section: Section | undefined, context: SkeletonContext): string[] {
  if (section === undefined) {
    return [];
  }
  const findings: string[] = [];
  const firstList = readBlocks(section.body).find((block) => block.every((line) => /^\s*\d+\.\s/u.test(line)));
  const steps = firstList?.length ?? 0;
  if (steps < MIN_QUICK_START_STEPS || steps > MAX_QUICK_START_STEPS) {
    findings.push(`## Quick start has ${String(steps)} steps; the skeleton wants ${String(MIN_QUICK_START_STEPS)} or ${String(MAX_QUICK_START_STEPS)}`);
  }
  const text = section.body.join('\n');
  if (context.hasDocsSite ?? true) {
    if (!text.includes(`](${docsSiteRoot(context.repo)}`)) {
      findings.push(`## Quick start does not offer the demo vault online at ${docsSiteRoot(context.repo)}`);
    }
  } else if (!hasOnlineDemoVaultLink(text)) {
    findings.push('## Quick start does not offer the demo vault online: no absolute https link into its demo-vault/ folder');
  }
  if (!text.includes(`${context.pluginId}-demo-vault.zip`)) {
    findings.push(`## Quick start does not offer the ${context.pluginId}-demo-vault.zip download`);
  }
  return findings;
}

function judgeRebranding(top: readonly string[], section: Section | undefined, context: SkeletonContext): string[] {
  if (context.pluginName === undefined || !isRenamed(context.pluginId, context.pluginName)) {
    return [];
  }
  const findings: string[] = [];
  const blocks = readFoldBlocks(top);
  const text = section?.body.join('\n');
  const noticeBlock = blocks.find((block) => REBRANDING_NOTICE_REGEXP.test(block.join('\n')));
  if (noticeBlock === undefined) {
    findings.push(`the plugin was renamed (its id is \`${context.pluginId}\`), so the line under the description must be: > formerly known as \`<old name>\`, see [Rebranding](#rebranding) section for more details`);
  } else {
    if (blocks[blocks.indexOf(noticeBlock) - 1] !== findDescriptionBlock(blocks)) {
      findings.push('the "formerly known as" line is not directly under the description');
    }
    const sentence = noticeBlock.join('\n').replace(REBRANDING_NOTICE_REGEXP, 'This plugin was formerly known as $<oldName>.');
    if (text?.includes(sentence) === false) {
      findings.push(`## Rebranding does not say: ${sentence}`);
    }
  }
  if (text === undefined) {
    findings.push('the plugin was renamed, so the README needs a ## Rebranding section between ## See also and ## Support');
  } else if (!text.includes(`previous id \`${context.pluginId}\``)) {
    findings.push(`## Rebranding does not say that the previous id \`${context.pluginId}\` is still used`);
  }
  return findings;
}

function judgeSectionOrder(sections: readonly Section[]): string[] {
  const findings: string[] = [];
  const titles = sections.map((section) => section.title);
  const unknown = titles.filter((title) => !SKELETON_SECTIONS.includes(title));
  if (unknown.length > 0) {
    findings.push(`sections the skeleton does not have: ${unknown.map((title) => `## ${title}`).join(', ')}`);
  }
  const missing = SKELETON_SECTIONS.filter((title) => !OPTIONAL_SECTIONS.has(title) && !titles.includes(title));
  if (missing.length > 0) {
    findings.push(`missing sections: ${missing.map((title) => `## ${title}`).join(', ')}`);
  }
  const known = titles.filter((title) => SKELETON_SECTIONS.includes(title));
  const expected = SKELETON_SECTIONS.filter((title) => known.includes(title));
  if (known.join('\n') !== expected.join('\n')) {
    findings.push(`sections out of order: ${known.join(', ')}; the skeleton's order is ${expected.join(', ')}`);
  }
  return findings;
}

function readBlocks(lines: readonly string[]): string[][] {
  const blocks: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line.trim() === '') {
      if (current.length > 0) {
        blocks.push(current);
      }
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) {
    blocks.push(current);
  }
  return blocks;
}

function readFoldBlocks(top: readonly string[]): string[][] {
  return readBlocks(top.filter((line) => !/^\s*<!--.*-->\s*$/u.test(line)));
}

function readHeaded(lines: readonly string[], heading: RegExp): Section[] {
  const sections: Section[] = [];
  let isInFence = false;
  for (const line of lines) {
    if (/^\s*```/u.test(line)) {
      isInFence = !isInFence;
    }
    const title = isInFence ? undefined : heading.exec(line)?.groups?.['title'];
    if (title === undefined) {
      sections.at(-1)?.body.push(line);
    } else {
      sections.push({ body: [], title });
    }
  }
  return sections;
}

function readSections(lines: readonly string[]): Section[] {
  return readHeaded(lines, /^##\s+(?<title>.+?)\s*$/u);
}

function readSubsections(lines: readonly string[]): Section[] {
  return readHeaded(lines, /^###\s+(?<title>.+?)\s*$/u);
}

function splitLines(text: string): string[] {
  return text.split(/\r?\n/u);
}
