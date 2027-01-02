/**
 * @file
 *
 * One of two files that prove in a real Obsidian that `clear-leftover-notices-vitest-setup.ts` removes the notice one
 * test file leaves over the button the next one clicks. Run both: the one that runs first only leaves the notice.
 */

import {
  expect,
  it
} from 'vitest';

import { clickLeftoverButtonOrLeaveOne } from '../../scripts/helpers/leftover-notice-fixture.ts';

it('should click the button the other file left under a notice', async () => {
  expect(['clicked', 'left']).toContain(await clickLeftoverButtonOrLeaveOne());
});
