/**
 * @file
 *
 * One description per plugin: `manifest.json` `description` is the source, the README's one-line description under
 * the H1 must say the same, and the plugin's `package.json` carries none, since a plugin is never published to `npm`.
 * The helpers here are shared by the `markdownlint` rule `plugin-readme-description`, the `ESLint` rules
 * `manifest-description` and `plugin-package-json-description`, and the release step that sets the `GitHub`
 * repository description.
 *
 * A published package (no plugin) is out of scope: its `package.json` `description` is the source, and its README lead
 * is free prose.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The README one-line description, with its 0-based line index.
 */
export interface ReadmeDescriptionLine {
  /**
   * The 0-based index of the line in the README.
   */
  readonly index: number;

  /**
   * The line as written, trimmed.
   */
  readonly text: string;
}

/**
 * Phrases a plugin's `manifest.json` `description` must not contain: each says nothing about what the plugin does.
 * Matched case-insensitively, on word boundaries.
 */
export const VAGUE_DESCRIPTION_PHRASES: readonly string[] = ['a lot of things', 'allows to', 'various', 'useful', 'experience.'];

const LITERAL_PLACEHOLDER_REGEXP = /\0(?<index>\d+)\0/gu;
const CODE_SPAN_REGEXP = /(?<fence>`+)(?<code>.+?)\k<fence>/gu;
const ESCAPE_REGEXP = /\\(?<character>[!"#$%&'()*+,./:;<=>?@[\\\]^_`{|}~-])/gu;
const BADGE_LINE_REGEXP = /^(?:\[?!\[[^\]]*\]\([^)]*\)(?:\]\([^)]*\))?\s*)+$/u;
const HEADING_REGEXP = /^#{1,6}\s/u;
const H1_REGEXP = /^#\s/u;

/**
 * Finds the README's one-line description: the first prose line after the H1, skipping blank lines, badge lines and
 * HTML comments. A heading or an HTML block reached first means there is none.
 *
 * @param lines - The README lines.
 * @returns The line, or `null` when the README has no H1 or no prose line before the next heading or HTML block.
 */
export function findReadmeDescriptionLine(lines: readonly string[]): null | ReadmeDescriptionLine {
  const h1Index = lines.findIndex((line) => H1_REGEXP.test(line));
  if (h1Index === -1) {
    return null;
  }

  for (const [offset, line] of lines.slice(h1Index + 1).entries()) {
    const index = h1Index + 1 + offset;
    const text = line.trim();
    if (text === '' || BADGE_LINE_REGEXP.test(text) || /^<!--.*-->$/u.test(text)) {
      continue;
    }
    return HEADING_REGEXP.test(text) || text.startsWith('<') ? null : { index, text };
  }

  return null;
}

/**
 * Finds the phrases of {@link VAGUE_DESCRIPTION_PHRASES} a description contains.
 *
 * @param description - The description to check.
 * @returns The phrases found, in the list's order.
 */
export function findVagueDescriptionPhrases(description: string): string[] {
  return VAGUE_DESCRIPTION_PHRASES.filter((phrase) => toPhraseRegExp(phrase).test(description));
}

/**
 * Whether a folder is an Obsidian plugin's repository root: it has a `manifest.json` and a `src/main.ts`.
 *
 * @param folder - The folder to check.
 * @returns Whether the folder is a plugin root.
 */
export function isPluginRoot(folder: string): boolean {
  return existsSync(join(folder, 'manifest.json')) && existsSync(join(folder, 'src', 'main.ts'));
}

/**
 * Reduces a Markdown line to the plain text it reads as: code spans and emphasis unwrapped, `[text](url)` and
 * `![alt](src)` read as their text, backslash escapes resolved and whitespace collapsed. A plain description passes
 * through with only its whitespace collapsed, so a `manifest.json` `description` is normalized the same way.
 *
 * @param markdown - The Markdown text.
 * @returns The plain text.
 */
export function normalizeMarkdownDescription(markdown: string): string {
  // Code spans and escaped characters are literal text: set aside first, so no emphasis or link pattern reads into them.
  const literals: string[] = [];
  function setAside(literal: string): string {
    literals.push(literal);
    return `\0${String(literals.length - 1)}\0`;
  }
  let text = markdown
    .replaceAll(CODE_SPAN_REGEXP, (_match, _fence: number | string, code: number | string) => setAside(String(code).trim()))
    .replaceAll(ESCAPE_REGEXP, (_match, character: number | string) => setAside(String(character)));

  text = text
    .replaceAll(/!?\[(?<label>[^\]]*)\]\([^)]*\)/gu, '$<label>')
    .replaceAll(/(?<marker>\*\*|__)(?<inner>.+?)\k<marker>/gu, '$<inner>')
    .replaceAll(/(?<!\w)\*(?<inner>[^*]+?)\*(?!\w)/gu, '$<inner>')
    .replaceAll(/(?<!\w)_(?<inner>[^_]+?)_(?!\w)/gu, '$<inner>');

  text = text.replaceAll(LITERAL_PLACEHOLDER_REGEXP, (_match, index: number | string) => String(literals[Number(index)]));
  return text.replaceAll(/\s+/gu, ' ').trim();
}

function toPhraseRegExp(phrase: string): RegExp {
  const escaped = phrase.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
  const end = /\w$/u.test(phrase) ? String.raw`\b` : '';
  return new RegExp(String.raw`\b${escaped}${end}`, 'iu');
}
