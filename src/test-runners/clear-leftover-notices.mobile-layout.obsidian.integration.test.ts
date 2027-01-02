/**
 * @file
 *
 * Checks in a real Obsidian in the mobile layout that a cleared notice does not hide the next one. Obsidian 1.16.0+
 * keeps the notices of a phone in a pile and shows the top one alone, and a notice stays in the pile after its element
 * is gone.
 */

import {
  evalInObsidian,
  withMobileLayout
} from 'obsidian-integration-testing';
import {
  expect,
  it,
  vi
} from 'vitest';

const mocks = vi.hoisted(() => ({
  hooks: [] as (() => Promise<void>)[]
}));
vi.mock('vitest', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vitest')>()),
  beforeAll: (hook: () => Promise<void>): void => {
    mocks.hooks.push(hook);
  }
}));

/**
 * Shows a sticky notice, as a test file would, leaves it there, and tells whether it can be seen.
 *
 * @returns Whether the notice can be seen.
 */
async function isNewNoticeVisible(): Promise<boolean> {
  return await evalInObsidian({
    callback({ obsidianModule: { Notice } }): boolean {
      return getComputedStyle(new Notice('Left by a test file', 0).messageEl).visibility === 'visible';
    }
  });
}

it('should leave no notice in the pile that hides the next one', async () => {
  await import('./clear-leftover-notices-vitest-setup.ts');
  expect(mocks.hooks).toHaveLength(1);
  const [startTestFile] = mocks.hooks;

  const visibilities = await withMobileLayout({
    callback: async () => {
      await startTestFile?.();
      const isFirstVisible = await isNewNoticeVisible();
      // The control: a second sticky notice is the one that cannot be seen.
      const isSecondVisible = await isNewNoticeVisible();
      await startTestFile?.();
      return { isFirstVisible, isNextVisible: await isNewNoticeVisible(), isSecondVisible };
    }
  });

  expect(visibilities).toEqual({ isFirstVisible: true, isNextVisible: true, isSecondVisible: false });
});
