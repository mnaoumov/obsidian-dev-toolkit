/**
 * @file
 *
 * The markdownlint configuration of this repository: the shared Obsidian one, with the soft-break rule turned on.
 */

import type { MarkdownlintCli2ConfigurationSchema as MarkdownlintCli2ConfigSchema } from '@mnaoumov/typescript-dev-toolkit/linters/markdownlint-types/@types/markdownlint-cli2-config-schema';

import { obsidianMarkdownlintCli2Config } from '../src/linters/markdownlint-cli2-config.ts';

export const config: MarkdownlintCli2ConfigSchema = {
  ...obsidianMarkdownlintCli2Config,
  config: {
    ...obsidianMarkdownlintCli2Config.config,
    // Turned ON here, against the shared default of OFF: every paragraph in this repository's markdown is one
    // physical line, and the rule is what keeps hard wrapping from coming back.
    'no-soft-break-in-paragraph': true,
    // Three sentences of the guides are about the raw YAML block of a Markdown file (a skill's `SKILL.md`, a file the
    // linters skip), not a note's properties, so they keep the word.
    'no-user-facing-frontmatter': {
      allowedPhrases: ['a frontmatter field', 'in the frontmatter and plain Markdown', 'HTML, front matter, URLs']
    }
  },
  ignores: [
    ...(obsidianMarkdownlintCli2Config.ignores ?? []),
    // The fixtures of the `no-user-facing-frontmatter` test: the failing one fails on purpose.
    'test-fixtures/no-user-facing-frontmatter/*.md',
    // The plugin roots of the `plugin-readme-description` test: each README is test input, not a document.
    'test-fixtures/plugin-readme-description/*/README.md',
    // The demo vaults of the docs-site generator test: Obsidian notes whose markers and wording are the test input.
    'test-fixtures/demo-vault-docs/*/*.md',
    // The plain request a Claude Code eval sends to the model, not a document: a heading would change the request.
    'plugins/*/evals/*/prompt.md'
  ]
};
