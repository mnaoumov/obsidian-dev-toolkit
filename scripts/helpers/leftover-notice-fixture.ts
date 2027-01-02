/**
 * @file
 *
 * The body the two `clear-leftover-notices-*` suites share. Each of them clicks the button the other one left under a
 * sticky notice, so whichever file runs second proves that the notice was cleared between the two, in any order.
 */

import { evalInObsidian } from 'obsidian-integration-testing';

const BUTTON_CLASS_NAME = 'leftover-notice-button';

/**
 * What a file did: `clicked` the button the other file left, or, as the first of the two, `left` a button under a
 * notice. `buried` is a cleared notice that still hides the next one, as Obsidian Mobile shows one notice at a time.
 * `uncovered` is a fixture that proves nothing, because its notice does not cover its button.
 */
export type LeftoverNoticeOutcome = 'buried' | 'clicked' | 'left' | 'uncovered';

/**
 * Clicks the button the other file left under a notice. When there is none, leaves a button under a sticky notice.
 *
 * @returns What was done.
 * @throws If the button the other file left cannot be clicked.
 */
export async function clickLeftoverButtonOrLeaveOne(): Promise<LeftoverNoticeOutcome> {
  return await evalInObsidian({
    async callback({ buttonClassName, lib: { clickElement, waitUntil }, obsidianModule: { Notice } }): Promise<LeftoverNoticeOutcome> {
      const leftoverButtonEl = document.querySelector<HTMLElement>(`.${buttonClassName}`);
      if (leftoverButtonEl) {
        let isClicked = false;
        leftoverButtonEl.addEventListener('click', () => {
          isClicked = true;
        });
        await clickElement({ element: leftoverButtonEl });
        // The event arrives a moment after the input is sent.
        await waitUntil({ message: 'the click on the button the other file left', predicate: () => isClicked });
        leftoverButtonEl.remove();

        const nextNotice = new Notice('Raised after the cleanup', 0);
        const { visibility } = getComputedStyle(nextNotice.messageEl);
        nextNotice.hide();
        return visibility === 'visible' ? 'clicked' : 'buried';
      }

      const { messageEl } = new Notice('Left by a test file', 0);
      const noticeEl = messageEl.closest('.notice') ?? messageEl;
      // The notice slides in; its final place is the one the button has to be under.
      await Promise.all(noticeEl.getAnimations().map(async (animation) => animation.finished));
      const { height, left, top, width } = noticeEl.getBoundingClientRect();

      const buttonEl = document.body.createEl('button', { cls: buttonClassName, text: 'Click me' });
      buttonEl.setCssStyles({ height: `${String(height)}px`, left: `${String(left)}px`, position: 'fixed', top: `${String(top)}px`, width: `${String(width)}px` });
      const HALF = 0.5;
      return noticeEl.contains(document.elementFromPoint(left + width * HALF, top + height * HALF)) ? 'left' : 'uncovered';
    },
    input: { buttonClassName: BUTTON_CLASS_NAME }
  });
}
