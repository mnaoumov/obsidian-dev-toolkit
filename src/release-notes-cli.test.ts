import {
  mkdtemp,
  readFile,
  rm
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { runWriteReleaseNotesCli } from './release-notes-cli.ts';

const { mockGetReleaseNotes } = vi.hoisted(() => ({
  mockGetReleaseNotes: vi.fn<(version: string) => Promise<string>>()
}));

vi.mock('@mnaoumov/typescript-dev-toolkit/version', () => ({
  getReleaseNotes: mockGetReleaseNotes
}));

const LINK = '**Full Changelog**: https://github.com/owner/plugin/compare/1.2.2...1.2.3';

describe('runWriteReleaseNotesCli', () => {
  let folder = '';
  let stderr = '';

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'release-notes-'));
    stderr = '';
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    vi.spyOn(process.stderr, 'write').mockImplementation((text) => {
      stderr += String(text);
      return true;
    });
  });

  afterEach(async () => {
    await rm(folder, { force: true, recursive: true });
  });

  it('should write the section with the compare link at the end', async () => {
    mockGetReleaseNotes.mockResolvedValue(`- a fix\n\n${LINK}`);
    const path = join(folder, 'notes.md');
    expect(await runWriteReleaseNotesCli(['1.2.3', path])).toBe(0);
    expect(mockGetReleaseNotes).toHaveBeenCalledWith('1.2.3');
    expect(await readFile(path, 'utf-8')).toBe(`- a fix\n\n${LINK}\n`);
  });

  it.each([LINK, LINK.replace('compare/1.2.2...', 'commits/')])('should refuse notes that are only %s', async (notes) => {
    mockGetReleaseNotes.mockResolvedValue(notes);
    expect(await runWriteReleaseNotesCli(['1.2.3', join(folder, 'notes.md')])).toBe(1);
    expect(stderr).toContain('CHANGELOG.md has no section for 1.2.3');
  });

  it.each([[[]], [['1.2.3']]])('should print its usage for the arguments %j', async (commandArguments) => {
    expect(await runWriteReleaseNotesCli(commandArguments)).toBe(1);
    expect(stderr).toBe('Usage: write-release-notes <tag> <file>\n');
  });

  it('should print a thrown non-error and exit 1', async () => {
    mockGetReleaseNotes.mockRejectedValue('bare');
    expect(await runWriteReleaseNotesCli(['1.2.3', join(folder, 'notes.md')])).toBe(1);
    expect(stderr).toBe('bare\n');
  });
});
