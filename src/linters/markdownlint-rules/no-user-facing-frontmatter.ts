/**
 * @file
 *
 * markdownlint rule: `no-user-facing-frontmatter`.
 *
 * Reports the word "frontmatter" (also "front matter" and "front-matter") in the prose of a Markdown file: text a user
 * reads calls the key-value data at the top of a note "properties", as Obsidian has since 1.4, and keeps
 * "frontmatter" for the raw YAML block, code and the API. The matcher and its allowed phrases are
 * `frontmatter-word.ts`'s.
 *
 * Read: paragraphs, lists, tables, emphasis, headings and link text. Not read:
 *
 * - code spans, fenced and indented code, math and HTML, where the word is code or markup;
 * - a block quote, which quotes somebody else's words;
 * - a link or image destination, a reference definition, an autolink, an Obsidian `[[wikilink]]`, an inline `<code>`
 *   element and a bare URL;
 * - the YAML block at the top of the file itself, which markdownlint never hands to a rule.
 *
 * The gloss "the YAML frontmatter at the top of the note" is allowed once per file, and reported from its second use.
 *
 * Files whose readers are developers or whose text is already published are skipped: {@link DEFAULT_EXCLUDED_FILE_NAMES}
 * by name, everything under {@link DEFAULT_EXCLUDED_FOLDERS}, plus the `excludedFiles` option, each a file name or a path
 * from the repository root.
 *
 * No autofix: "frontmatter" becomes "properties" with the sentence rewritten around it, and the right noun phrase
 * ("the properties", "a property") needs judgement.
 */

import type {
  MicromarkToken,
  Rule
} from 'markdownlint';

import {
  basename,
  relative,
  resolve
} from 'node:path';
import process from 'node:process';

import type { FrontmatterWordRuleOptions } from '../frontmatter-word.ts';

import { findFrontmatterWords } from '../frontmatter-word.ts';

/**
 * The rule's name, as it is spelled in a `markdownlint-cli2` configuration.
 */
export const NO_USER_FACING_FRONTMATTER_RULE_NAME = 'no-user-facing-frontmatter';

/**
 * The file names skipped by default: agent instructions, whose reader is a developer writing code against the API, and
 * the changelog, whose released entries stay as they were published.
 */
export const DEFAULT_EXCLUDED_FILE_NAMES: readonly string[] = ['AGENTS.md', 'CHANGELOG.md', 'CLAUDE.md'];

/**
 * The folders skipped by default, as paths from the repository root: the topic files an `AGENTS.md` too long to load
 * whole into every session is split into, whose reader is the same developer.
 */
export const DEFAULT_EXCLUDED_FOLDERS: readonly string[] = ['.agents/docs', 'docs/agents'];

/**
 * The options of the Markdown rule.
 */
export interface NoUserFacingFrontmatterRuleOptions extends FrontmatterWordRuleOptions {
  /**
   * More files to skip, each a file name or a path from the repository root, on top of
   * {@link DEFAULT_EXCLUDED_FILE_NAMES} and {@link DEFAULT_EXCLUDED_FOLDERS}.
   */
  readonly excludedFiles?: readonly string[];
}

/**
 * The token types whose whole subtree is skipped.
 */
const EXCLUDED_TOKEN_TYPES = new Set([
  'autolink',
  'blockQuote',
  'codeFenced',
  'codeIndented',
  'codeText',
  'definition',
  'htmlFlow',
  'htmlText',
  'literalAutolink',
  'mathFlow',
  'mathText',
  'reference',
  'resource'
]);

/**
 * The prefix of the token types markdownlint appends for a reference with no definition, which repeat text the tree
 * already holds.
 */
const UNDEFINED_REFERENCE_TOKEN_TYPE_PREFIX = 'undefinedReference';

/**
 * The line spans micromark reads as plain text that are not prose: an Obsidian wikilink, an inline `<code>` element, a
 * URL.
 */
const EXCLUDED_LINE_PATTERNS: readonly RegExp[] = [
  /\[\[[^\]]*\]\]/g,
  /<code\b[^>]*>[\s\S]*?<\/code>/gi,
  /\b[a-z][\w+.-]*:\/\/\S+/gi
];

/**
 * A column range of one line, 1-based, end exclusive.
 */
interface ColumnRange {
  readonly end: number;
  readonly start: number;
}

/**
 * A markdownlint rule reporting "frontmatter" in user-facing Markdown prose.
 */
export const noUserFacingFrontmatterRule: Rule = {
  description: 'User-facing text says "properties"; "frontmatter" only for the raw YAML block, code and the API',
  function: (params, onError) => {
    // The markdownlint engine hands an enabled rule its configuration object, or an empty one when the rule is merely `true`.
    const options = params.config as NoUserFacingFrontmatterRuleOptions;
    if (isExcludedFile(params.name, options.excludedFiles ?? [])) {
      return;
    }

    const rangesByLine = new Map<number, ColumnRange[]>();
    collectProseRanges(params.parsers.micromark.tokens, rangesByLine);
    let hasSeenGloss = false;

    for (const [index, line] of params.lines.entries()) {
      const lineNumber = index + 1;
      const ranges = rangesByLine.get(lineNumber);
      if (!ranges) {
        continue;
      }

      const excludedRanges = findExcludedRanges(line);
      for (const match of findFrontmatterWords(line, options.allowedPhrases)) {
        const column = match.index + 1;
        const end = column + match.word.length;
        const isInProse = ranges.some((range) => range.start <= column && end <= range.end);
        const isExcluded = excludedRanges.some((range) => range.start <= column && end <= range.end);
        if (!isInProse || isExcluded) {
          continue;
        }

        if (match.isInGloss && !hasSeenGloss) {
          hasSeenGloss = true;
          continue;
        }

        onError({
          detail: match.isInGloss
            ? 'The gloss "the YAML frontmatter at the top of the note" is used once per file; later mentions say "properties"'
            : `Say "properties" instead of "${match.word}"; keep "${match.word}" only for the raw YAML block, code and the API`,
          lineNumber,
          range: [column, match.word.length]
        });
      }
    }
  },
  names: [NO_USER_FACING_FRONTMATTER_RULE_NAME],
  parser: 'micromark',
  tags: ['language']
};

/**
 * Collects the column ranges of the prose `data` tokens, line by line, skipping the excluded subtrees.
 *
 * @param tokens - The tokens to walk.
 * @param rangesByLine - The ranges collected so far, keyed by line number.
 */
function collectProseRanges(tokens: readonly MicromarkToken[], rangesByLine: Map<number, ColumnRange[]>): void {
  for (const token of tokens) {
    if (EXCLUDED_TOKEN_TYPES.has(token.type) || token.type.startsWith(UNDEFINED_REFERENCE_TOKEN_TYPE_PREFIX)) {
      continue;
    }

    if (token.type === 'data') {
      const ranges = rangesByLine.get(token.startLine) ?? [];
      ranges.push({ end: token.endColumn, start: token.startColumn });
      rangesByLine.set(token.startLine, mergeRanges(ranges));
      continue;
    }

    collectProseRanges(token.children, rangesByLine);
  }
}

/**
 * Finds the spans of a line that micromark reads as text but that are not prose.
 *
 * @param line - The line.
 * @returns The 1-based column ranges, end exclusive.
 */
function findExcludedRanges(line: string): ColumnRange[] {
  const ranges: ColumnRange[] = [];
  for (const pattern of EXCLUDED_LINE_PATTERNS) {
    for (const match of line.matchAll(pattern)) {
      ranges.push({ end: match.index + match[0].length + 1, start: match.index + 1 });
    }
  }
  return ranges;
}

/**
 * Tells whether a file is skipped.
 *
 * @param fileName - The file name markdownlint gives, as passed on its command line.
 * @param excludedFiles - The project's own excluded files.
 * @returns Whether the file is skipped.
 */
function isExcludedFile(fileName: string, excludedFiles: readonly string[]): boolean {
  const name = basename(fileName);
  if (DEFAULT_EXCLUDED_FILE_NAMES.includes(name)) {
    return true;
  }

  const relativePath = relative(process.cwd(), resolve(process.cwd(), fileName)).replaceAll('\\', '/');
  return DEFAULT_EXCLUDED_FOLDERS.some((folder) => relativePath.startsWith(`${folder}/`))
    || excludedFiles.some((excludedFile) => excludedFile === name || excludedFile.replaceAll('\\', '/') === relativePath);
}

/**
 * Merges ranges that touch or overlap, so a word micromark splits across adjacent `data` tokens is still inside one.
 *
 * @param ranges - The ranges of one line.
 * @returns The merged ranges.
 */
function mergeRanges(ranges: readonly ColumnRange[]): ColumnRange[] {
  const merged: ColumnRange[] = [];
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) {
      merged[merged.length - 1] = { end: Math.max(last.end, range.end), start: last.start };
    } else {
      merged.push(range);
    }
  }
  return merged;
}
