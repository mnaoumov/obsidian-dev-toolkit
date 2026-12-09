/**
 * @file
 *
 * Unit tests for `mobile-screenshot-status-bar.ts`: the rule over a temporary plugin project on disk, with the
 * committed fixture frames copied into its `images/screenshots/`.
 */

import type { LintError } from 'markdownlint';

import { lint } from 'markdownlint/promise';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs';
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

import type { MobileScreenshotStatusBarRuleOptions } from './mobile-screenshot-status-bar.ts';

import {
  MOBILE_SCREENSHOT_STATUS_BAR_RULE_NAME,
  mobileScreenshotStatusBarRule
} from './mobile-screenshot-status-bar.ts';

const FIXTURES = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'mobile-screenshots');
const LIVE = 'device-frame-live-status-bar.png';
const PAINTED = 'device-frame-painted-status-bar.png';
const PAGE = 'page-frame-content-at-top.png';

let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'mobile-screenshot-status-bar-'));
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  writeFileSync(join(root, 'manifest.json'), JSON.stringify({ id: 'sample' }));
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src', 'main.ts'), '');
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { force: true, recursive: true });
});

interface LintFileOptions {
  readonly content?: string;
  readonly fileName?: string;
  readonly ruleOptions?: MobileScreenshotStatusBarRuleOptions;
}

function addFrames(frames: Record<string, Buffer | string>): void {
  const folder = join(root, 'images', 'screenshots');
  mkdirSync(folder, { recursive: true });
  for (const [name, source] of Object.entries(frames)) {
    if (typeof source === 'string') {
      copyFileSync(join(FIXTURES, source), join(folder, name));
    } else {
      writeFileSync(join(folder, name), source);
    }
  }
}

function details(errors: readonly LintError[]): [number, null | string][] {
  return errors.map((error) => [error.lineNumber, error.errorDetail]);
}

async function lintFile(options: LintFileOptions = {}): Promise<LintError[]> {
  const path = join(root, options.fileName ?? 'README.md');
  writeFileSync(path, options.content ?? '# Sample\n');
  const results = await lint({
    config: { default: false, [MOBILE_SCREENSHOT_STATUS_BAR_RULE_NAME]: options.ruleOptions ?? true },
    customRules: [mobileScreenshotStatusBarRule],
    files: [path]
  });
  return results[path] ?? [];
}

const LIVE_DETAIL = 'still carries the live status bar in its top 48 px (clock at the left, icons at the right); '
  + 'run the device frame through paintOutStatusBar and capture it again';

describe('mobile-screenshot-status-bar', () => {
  it('should pass painted device frames, page frames and frames of other kinds', async () => {
    addFrames({ 'screenshot-desktop-1.png': LIVE, 'screenshot-mobile-1.png': PAINTED, 'screenshot-mobile-2.png': PAGE });
    expect(await lintFile()).toEqual([]);
  });

  it('should report a live status bar on the line naming the frame', async () => {
    addFrames({ 'screenshot-mobile-1.png': PAINTED, 'screenshot-mobile-2.png': LIVE });
    const content = '# Sample\n\nText.\n\n<img src="images/screenshots/screenshot-mobile-2.png" alt="A frame">\n';
    expect(details(await lintFile({ content }))).toEqual([[5, `images/screenshots/screenshot-mobile-2.png ${LIVE_DETAIL}`]]);
  });

  it('should report a frame the README does not show on line 1', async () => {
    addFrames({ 'screenshot-mobile-3.png': LIVE });
    expect(details(await lintFile())).toEqual([[1, `images/screenshots/screenshot-mobile-3.png ${LIVE_DETAIL}`]]);
  });

  it('should report a frame it cannot read', async () => {
    addFrames({ 'screenshot-mobile-1.png': Buffer.from('not a png') });
    expect(details(await lintFile())).toEqual([[1, 'images/screenshots/screenshot-mobile-1.png cannot be read: Error: Not a PNG file: the signature is missing.']]);
  });

  it('should leave an excluded frame alone', async () => {
    addFrames({ 'screenshot-mobile-1.png': LIVE });
    expect(await lintFile({ ruleOptions: { excludedFiles: ['screenshot-mobile-1.png'] } })).toEqual([]);
  });

  it('should take the band height from its option', async () => {
    addFrames({ 'screenshot-mobile-1.png': LIVE });
    // A 9 px band holds only the blank rows above the clock.
    expect(await lintFile({ ruleOptions: { bandHeightInPixels: 9 } })).toEqual([]);
  });

  it('should leave other Markdown files alone', async () => {
    addFrames({ 'screenshot-mobile-1.png': LIVE });
    expect(await lintFile({ fileName: 'CHANGELOG.md' })).toEqual([]);
  });

  it('should leave a project that is not a plugin alone', async () => {
    addFrames({ 'screenshot-mobile-1.png': LIVE });
    rmSync(join(root, 'src', 'main.ts'));
    expect(await lintFile()).toEqual([]);
    rmSync(join(root, 'manifest.json'));
    expect(await lintFile()).toEqual([]);
  });

  it('should pass a plugin with no screenshots folder', async () => {
    expect(await lintFile()).toEqual([]);
  });
});
