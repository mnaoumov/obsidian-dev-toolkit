/**
 * @file
 *
 * The shared matcher of the two rules that keep "frontmatter" out of user-facing text: the `markdownlint` rule
 * `no-user-facing-frontmatter` and the `ESLint` rule of the same name.
 *
 * Since Obsidian 1.4 its own user-facing word for the key-value data at the top of a note is "properties" (the
 * Properties view, the `Properties` core plugin, the help page). "Frontmatter" is the storage format and the API's word
 * (`frontmatter`, `processFrontMatter`, `FrontMatterCache`), so text a user reads says "properties" and keeps
 * "frontmatter" for the raw YAML block, code and the API. Code is never read by either rule, and what is left is
 * allowed by phrase:
 *
 * - the plugin names that are about the YAML itself ({@link DEFAULT_ALLOWED_FRONTMATTER_PHRASES});
 * - the gloss {@link FRONTMATTER_GLOSS}, which a text may use once to tie the two words together;
 * - the project's own `allowedPhrases`, for text about the raw YAML block that a phrase can name.
 *
 * A sentence about the raw YAML that no phrase covers disables the rule on its line, with the reason.
 */

/**
 * One reported word.
 */
export interface FrontmatterWordMatch {
  /**
   * The 0-based index of the word in the text.
   */
  readonly index: number;
  /**
   * Whether the word is part of the gloss {@link FRONTMATTER_GLOSS}.
   */
  readonly isInGloss: boolean;
  /**
   * The word as written: `frontmatter`, `front matter` or `front-matter`, in any case.
   */
  readonly word: string;
}

/**
 * The options both rules take.
 */
export interface FrontmatterWordRuleOptions {
  /**
   * Phrases, matched without regard to case, inside which the word is allowed, on top of
   * {@link DEFAULT_ALLOWED_FRONTMATTER_PHRASES}.
   */
  readonly allowedPhrases?: readonly string[];
}

/**
 * A range of a text, 0-based, end exclusive.
 */
interface TextRange {
  readonly end: number;
  readonly start: number;
}

/**
 * The gloss a text may use once, at the first mention: "properties (the YAML frontmatter at the top of the note)".
 */
export const FRONTMATTER_GLOSS = 'the YAML frontmatter at the top of the note';

/**
 * The phrases inside which the word is always allowed: the names of plugins whose subject is the raw YAML.
 */
export const DEFAULT_ALLOWED_FRONTMATTER_PHRASES: readonly string[] = [
  'Frontmatter Markdown Links',
  'Preserve Frontmatter Formatting'
];

/**
 * The word in its three spellings.
 */
const FRONTMATTER_WORD_REGEXP = /\bfront[\s-]?matter\b/giu;

/**
 * The word "properties" or "property", which a setting description must also say to keep "frontmatter" for search.
 */
const PROPERTIES_WORD_REGEXP = /\b(?:property|properties)\b/iu;

/**
 * The JSON schema of the options both rules take.
 */
export const FRONTMATTER_WORD_RULE_SCHEMA = [
  {
    additionalProperties: false,
    properties: {
      allowedPhrases: {
        items: { type: 'string' },
        type: 'array'
      }
    },
    type: 'object'
  }
] as const;

/**
 * Tells whether a text also says "properties" or "property", which is what lets a setting description keep one
 * "frontmatter" so Obsidian's settings search finds the setting under either word.
 *
 * @param text - The text.
 * @returns Whether the text says "properties".
 */
export function containsPropertiesWord(text: string): boolean {
  return PROPERTIES_WORD_REGEXP.test(text);
}

/**
 * Finds every "frontmatter" in a text that no allowed phrase covers. A word inside the gloss is returned too, marked
 * {@link FrontmatterWordMatch.isInGloss}, so the caller decides how many glosses a text may hold.
 *
 * @param text - The text.
 * @param allowedPhrases - The project's own allowed phrases.
 * @returns The matches, in order.
 */
export function findFrontmatterWords(text: string, allowedPhrases: readonly string[] = []): FrontmatterWordMatch[] {
  const allowedRanges = findPhraseRanges(text, [...DEFAULT_ALLOWED_FRONTMATTER_PHRASES, ...allowedPhrases]);
  const glossRanges = findPhraseRanges(text, [FRONTMATTER_GLOSS]);
  const matches: FrontmatterWordMatch[] = [];

  for (const match of text.matchAll(FRONTMATTER_WORD_REGEXP)) {
    const start = match.index;
    const end = start + match[0].length;
    if (allowedRanges.some((range) => range.start <= start && end <= range.end)) {
      continue;
    }

    matches.push({
      index: start,
      isInGloss: glossRanges.some((range) => range.start <= start && end <= range.end),
      word: match[0]
    });
  }

  return matches;
}

/**
 * Finds every occurrence of the phrases in a text, without regard to case.
 *
 * @param text - The text.
 * @param phrases - The phrases.
 * @returns The ranges, end exclusive.
 */
function findPhraseRanges(text: string, phrases: readonly string[]): TextRange[] {
  const lowerText = text.toLowerCase();
  const ranges: TextRange[] = [];
  for (const phrase of phrases) {
    const lowerPhrase = phrase.toLowerCase();
    if (lowerPhrase.length === 0) {
      continue;
    }
    let index = lowerText.indexOf(lowerPhrase);
    while (index !== -1) {
      ranges.push({ end: index + lowerPhrase.length, start: index });
      index = lowerText.indexOf(lowerPhrase, index + lowerPhrase.length);
    }
  }
  return ranges;
}
