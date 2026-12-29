import {
  describe,
  expect,
  it
} from 'vitest';

import { isCodeButtonInfo } from './code-button-languages.ts';

describe('isCodeButtonInfo', () => {
  it.each(['codescript-toolkit-button', 'code-button', ' codescript-toolkit-button '])('should accept %j', (info) => {
    expect(isCodeButtonInfo(info)).toBe(true);
  });

  it.each(['', 'ts', 'codescript-toolkit-script', 'code-button-old', 'codescript-toolkit-button "Run"'])('should refuse %j', (info) => {
    expect(isCodeButtonInfo(info)).toBe(false);
  });
});
