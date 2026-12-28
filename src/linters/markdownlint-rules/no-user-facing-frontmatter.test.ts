import type { LintError } from 'markdownlint';

import { lint } from 'markdownlint/promise';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  describe,
  expect,
  it
} from 'vitest';

import {
  NO_USER_FACING_FRONTMATTER_RULE_NAME,
  noUserFacingFrontmatterRule
} from './no-user-facing-frontmatter.ts';

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'no-user-facing-frontmatter');

async function lintMarkdown(markdown: string, ruleConfig: unknown = true, name = 'content'): Promise<LintError[]> {
  const results = await lint({
    config: { default: false, [NO_USER_FACING_FRONTMATTER_RULE_NAME]: ruleConfig },
    customRules: [noUserFacingFrontmatterRule],
    strings: { [name]: markdown }
  });
  return results[name] ?? [];
}

function toPositions(errors: readonly LintError[]): [number, null | number[]][] {
  return errors.map((error) => [error.lineNumber, error.errorRange]);
}

describe('no-user-facing-frontmatter', () => {
  it('should report every user-facing mention in the failing fixture', async () => {
    const errors = await lintMarkdown(readFileSync(join(FIXTURES_FOLDER, 'failing.md'), 'utf-8'));
    expect(toPositions(errors)).toEqual([
      [1, [3, 11]],
      [3, [47, 11]],
      [5, [14, 12]],
      [6, [14, 12]],
      [8, [86, 11]]
    ]);
    expect(errors[0]?.errorDetail).toBe('Say "properties" instead of "Frontmatter"; keep "Frontmatter" only for the raw YAML block, code and the API');
    expect(errors[4]?.errorDetail).toContain('once per file');
  });

  it('should report nothing in the passing fixture', async () => {
    expect(await lintMarkdown(readFileSync(join(FIXTURES_FOLDER, 'passing.md'), 'utf-8'))).toEqual([]);
  });

  it('should allow the phrases a project adds', async () => {
    expect(await lintMarkdown('Keep the frontmatter delimiters.\n', { allowedPhrases: ['frontmatter delimiters'] })).toEqual([]);
    expect(await lintMarkdown('Keep the frontmatter delimiters.\n', { allowedPhrases: [''] })).toHaveLength(1);
  });

  it.each(['AGENTS.md', 'CHANGELOG.md', 'CLAUDE.md', 'docs/CHANGELOG.md', 'docs/agents/release.md', '.agents/docs/scripts/build.md'])('should skip %s', async (name) => {
    expect(await lintMarkdown('The frontmatter.\n', true, name)).toEqual([]);
  });

  it.each(['docs/agents.md', 'docs/agents-guide/release.md', 'demo-vault/docs/agents/release.md'])('should read %s, which is no agent topic file', async (name) => {
    expect(await lintMarkdown('The frontmatter.\n', true, name)).toHaveLength(1);
  });

  it('should skip the files a project excludes, by name or by path', async () => {
    expect(await lintMarkdown('The frontmatter.\n', { excludedFiles: ['NOTES.md'] }, 'NOTES.md')).toEqual([]);
    expect(await lintMarkdown('The frontmatter.\n', { excludedFiles: ['docs\\api.md'] }, 'docs/api.md')).toEqual([]);
    expect(await lintMarkdown('The frontmatter.\n', { excludedFiles: ['docs/other.md'] }, 'docs/api.md')).toHaveLength(1);
  });

  it('should leave a URL micromark reads as text alone', async () => {
    expect(await lintMarkdown('Open ftp://example.com/frontmatter now.\n')).toEqual([]);
  });
});
