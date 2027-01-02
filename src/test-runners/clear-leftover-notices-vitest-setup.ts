/**
 * @file
 *
 * Vitest per-worker setup that removes the notices an earlier test file left on screen.
 *
 * The files of an integration project share one Obsidian window, and a notice outlives the file that raised it: a
 * sticky one stays until something closes it. It covers whatever is under it, so the next file's `clickElement` on a
 * covered button waits for a hit that never comes and fails, in a file that did nothing wrong. Which file is the next
 * one depends on the order of the run, so the failure can show on one machine and not on another.
 *
 * `defineObsidianPluginVitestConfig` lists it in the `setupFiles` of every project that drives an Obsidian window. A
 * project that replaces `setupFiles` adds it after `obsidian-integration-testing/vitest-setup`.
 *
 * **The first file after the window loads keeps its notices.** What is on screen then was raised by the startup, not by
 * a test file, and a suite may be about exactly that notice, or must answer it before it takes a screenshot.
 */

import { evalInObsidian } from 'obsidian-integration-testing';
import {
  beforeAll,
  inject
} from 'vitest';

/**
 * The `window` namespace of this package, where the mark of an earlier test file is kept.
 */
interface ObsidianDevToolkitNamespace {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The first test file sets the mark the later ones read.
  hasTestFileStarted?: boolean;
}

/**
 * The renderer's `window`, carrying this package's namespace.
 */
interface ObsidianDevToolkitWindow {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Created here when the harness plugin did not create it.
  __obsidianDevToolkit?: ObsidianDevToolkitNamespace;
}

/**
 * Removes the notices an earlier test file left on screen, and marks the window as used by a test file.
 *
 * A failure is logged, never thrown: the notices of the file before say nothing about this file, and a window that
 * cannot be reached fails this file's own tests, with the harness's error.
 */
async function clearLeftoverNotices(): Promise<void> {
  // No vault to look at: the global setup failed, or the project's own one gives each test a vault of its own. Without
  // this check the call below would start an Obsidian of its own.
  if (inject('setupError') !== undefined || (inject('temporaryVaultPath') as string | undefined) === undefined) {
    return;
  }

  try {
    await evalInObsidian({
      callback({ obsidianModule: { Notice } }): void {
        const obsidianDevToolkitWindow = window as ObsidianDevToolkitWindow;
        obsidianDevToolkitWindow.__obsidianDevToolkit ??= {};
        const namespace = obsidianDevToolkitWindow.__obsidianDevToolkit;

        if (!namespace.hasTestFileStarted) {
          namespace.hasTestFileStarted = true;
          return;
        }

        // The active document is another one while a popout window has the focus.
        for (const noticeDocument of new Set([activeDocument, document])) {
          // Only the notices: Obsidian shows the next one in the same container, so that has to stay.
          for (const noticeEl of noticeDocument.querySelectorAll('.notice')) {
            noticeEl.remove();
          }
        }

        // A phone shows the top notice of its pile alone, and only `hide()` takes one out of it: a notice whose element
        // is gone would keep the next one invisible. It is the class that knows them, and it tells them on a change.
        // Obsidian before 1.16.0 has no pile.
        if (!('updatePile' in Notice)) {
          return;
        }

        let pile: InstanceType<typeof Notice>[] = [];
        const { onPileChange } = Notice;
        Notice.onPileChange = (changedPile): void => {
          pile = changedPile;
        };
        Notice.updatePile();
        Notice.onPileChange = onPileChange;
        for (const notice of pile) {
          notice.hide();
        }
      }
    });
  } catch (error: unknown) {
    console.warn('Could not clear the notices of the earlier test files.', error);
  }
}

beforeAll(clearLeftoverNotices);
