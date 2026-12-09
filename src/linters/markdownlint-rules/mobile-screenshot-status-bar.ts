/**
 * @file
 *
 * markdownlint rule: `mobile-screenshot-status-bar`.
 *
 * Refuses a committed mobile screenshot that still carries the live Android status bar (clock, radio and battery
 * icons), which changes on every re-capture and so makes the frame impossible to reproduce. The fix is to run the
 * device frame through `obsidian-integration-testing`'s `paintOutStatusBar` before it is captioned, and re-capture.
 *
 * It runs on the repository-root `README.md` of an Obsidian plugin (a project with a `manifest.json` and a
 * `src/main.ts`), the one Markdown file every plugin lints, and checks every `images/screenshots/screenshot-mobile-*.png`
 * the repository holds, whether or not the README shows it. A finding lands on the first line naming the frame, or on
 * line 1. How a live status bar is told from a page capture is in `../mobile-screenshot-status-bar.ts`.
 *
 * Options: `bandHeightInPixels` (default 48, the band of the committed 900 px wide frames), and `excludedFiles`, file
 * names under `images/screenshots/` the rule leaves alone, for a frame whose top really is a clock at the left and
 * icons at the right with nothing between.
 *
 * Nothing is fixable: the frame has to be captured again.
 */

import type { Rule } from 'markdownlint';

import {
  existsSync,
  readdirSync,
  readFileSync
} from 'node:fs';
import {
  join,
  resolve
} from 'node:path';
import process from 'node:process';

import {
  DEFAULT_STATUS_BAR_BAND_HEIGHT_IN_PIXELS,
  detectLiveStatusBarInPng
} from '../mobile-screenshot-status-bar.ts';

/**
 * The rule's name, as it is spelled in a `markdownlint-cli2` configuration.
 */
export const MOBILE_SCREENSHOT_STATUS_BAR_RULE_NAME = 'mobile-screenshot-status-bar';

/**
 * Options of the `mobile-screenshot-status-bar` rule.
 */
export interface MobileScreenshotStatusBarRuleOptions {
  /**
   * The status-bar band height, in pixels of the committed frame. Default 48.
   */
  readonly bandHeightInPixels?: number;

  /**
   * File names under `images/screenshots/` to leave alone.
   */
  readonly excludedFiles?: readonly string[];
}

const MOBILE_SCREENSHOT_FILE_NAME_REGEXP = /^screenshot-mobile-.*\.png$/u;

/**
 * A markdownlint rule refusing a committed mobile screenshot that still carries the live Android status bar.
 */
export const mobileScreenshotStatusBarRule: Rule = {
  description: 'Committed mobile screenshot still carries the live device status bar',
  function: (params, onError) => {
    const root = process.cwd();
    if ((resolve(root, params.name) !== resolve(root, 'README.md')) || !existsSync(join(root, 'manifest.json')) || !existsSync(join(root, 'src', 'main.ts'))) {
      return;
    }
    const folder = join(root, 'images', 'screenshots');
    if (!existsSync(folder)) {
      return;
    }

    // The markdownlint engine hands an enabled rule its configuration object, or an empty one when the rule is merely `true`.
    const options = params.config as MobileScreenshotStatusBarRuleOptions;
    const bandHeightInPixels = options.bandHeightInPixels ?? DEFAULT_STATUS_BAR_BAND_HEIGHT_IN_PIXELS;
    const excludedFiles = new Set(options.excludedFiles);
    const fileNames = readdirSync(folder).filter((name) => MOBILE_SCREENSHOT_FILE_NAME_REGEXP.test(name) && !excludedFiles.has(name)).sort();

    for (const fileName of fileNames) {
      const relativePath = `images/screenshots/${fileName}`;
      let detail: null | string;
      try {
        const verdict = detectLiveStatusBarInPng(readFileSync(join(folder, fileName)), bandHeightInPixels);
        detail = verdict.hasLiveStatusBar
          ? `${relativePath} still carries the live status bar in its top ${String(bandHeightInPixels)} px (clock at the left, icons at the right); `
            + 'run the device frame through paintOutStatusBar and capture it again'
          : null;
      } catch (error) {
        detail = `${relativePath} cannot be read: ${String(error)}`;
      }
      if (detail === null) {
        continue;
      }
      const lineIndex = params.lines.findIndex((line) => line.includes(relativePath));
      onError({ detail, lineNumber: lineIndex + 1 || 1 });
    }
  },
  names: [MOBILE_SCREENSHOT_STATUS_BAR_RULE_NAME],
  parser: 'none',
  tags: ['images']
};
