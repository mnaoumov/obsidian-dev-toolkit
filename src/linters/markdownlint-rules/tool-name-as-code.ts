/**
 * @file
 * Requires command, tool, package, framework, shell and service names in Markdown prose to be code spans.
 * Names match exactly, longest first. Parser ranges exclude code, headings, block quotes, HTML and links;
 * line masks also exclude quoted text, template tags, wikilinks, inline code elements and URLs.
 * A name that opens a specifier (`node:fs/promises`, `npm:package`) is marked together with the rest of it, and so is
 * a package manager's `run` of a script whose name holds a colon (`npm run lint:md`).
 */

import type { Rule } from 'markdownlint';

import { escapeRegExp } from '@mnaoumov/typescript-lib/reg-exp';

import { getMarkdownProseRanges } from '../markdown-prose.ts';
import { TOOL_NAMES } from '../tool-names.ts';

/**
Options for the tool-name Markdown rule.
 */
export interface ToolNameRuleOptions {
  /**
  Extra exact spellings to require as code.
   */
  readonly additionalToolNames?: readonly string[];
  /**
  Spellings to skip, including names added by the project.
   */
  readonly excludedToolNames?: readonly string[];
}

/**
The rule's configuration key.
 */
export const TOOL_NAME_AS_CODE_RULE_NAME = 'tool-name-as-code';

/**
Non-prose spans that the Markdown parser can expose as data.
 */
const EXCLUDED_LINE_PATTERN = /<%[^\r\n]*?%>|"[^"]*"|“[^”]*”|\[\[[^\]]*\]\]|<code\b[^>]*>.*?<\/code>|\b[a-z][\w+.-]*:\/\/\S+/gi;

/**
Package managers whose `run <script>` is one command.
 */
const SCRIPT_RUNNERS: readonly string[] = ['bun', 'npm', 'pnpm', 'yarn'];

/**
A script name that holds a colon, after the package manager that runs it: `run lint:md`.
 */
const COLON_SCRIPT = String.raw` run \w[\w-]*(?::\w[\w-]*)+`;

/**
The rest of a specifier after its opening tool name: `:os`, `:fs/promises`, `:@scope/package@1.2`.
 */
const SPECIFIER_REST = String.raw`:@?\w+(?:[./:@-]+\w+)*`;

/**
What may not precede a match: a word, path, scope or member character, or a word and its colon.
 */
const LEADING_BOUNDARY = String.raw`(?<![\w./@\\-]|\w:)`;

/**
What may not follow a match: a word, path or scope character, or a dot or colon with no space after it.
 */
const TRAILING_BOUNDARY = String.raw`(?![\w/@\\-]|[.:][\w@])`;

/**
A fixable rule requiring tool and service names in prose to be marked as code.
 */
export const toolNameAsCodeRule: Rule = {
  description: 'Tool or service name is not marked as code (wrap it in backticks)',
  function: (params, onError) => {
    const options = params.config as ToolNameRuleOptions;
    const excluded = new Set(options.excludedToolNames);
    const names = [...new Set([...TOOL_NAMES, ...(options.additionalToolNames ?? [])])].filter((name) => name !== '' && !excluded.has(name));
    if (names.length === 0) {
      return;
    }
    const alternatives = names.sort((a, b) => b.length - a.length).map((name) => escapeRegExp(name)).join('|');
    const scriptRunners = SCRIPT_RUNNERS.filter((name) => names.includes(name)).join('|');
    const candidates = [
      ...(scriptRunners === '' ? [] : [`(?:${scriptRunners})${COLON_SCRIPT}`]),
      `(?:${alternatives})(?:${SPECIFIER_REST})?`
    ].join('|');
    const pattern = new RegExp(`${LEADING_BOUNDARY}(?:${candidates})${TRAILING_BOUNDARY}`, 'g');
    const prose = getMarkdownProseRanges(params.parsers.micromark.tokens);
    for (const [index, line] of params.lines.entries()) {
      const ranges = prose.get(index + 1);
      if (!ranges) {
        continue;
      }
      const masked = line.replaceAll(EXCLUDED_LINE_PATTERN, (text) => ' '.repeat(text.length));
      for (const match of masked.matchAll(pattern)) {
        const column = match.index + 1;
        const name = match[0];
        if (ranges.every((range) => !(range.start <= column && column + name.length <= range.end))) {
          continue;
        }
        onError({
          detail: `Wrap \`${name}\` in backticks`,
          fixInfo: { deleteCount: name.length, editColumn: column, insertText: `\`${name}\`` },
          lineNumber: index + 1,
          range: [column, name.length]
        });
      }
    }
  },
  names: [TOOL_NAME_AS_CODE_RULE_NAME],
  parser: 'micromark',
  tags: ['code']
};
