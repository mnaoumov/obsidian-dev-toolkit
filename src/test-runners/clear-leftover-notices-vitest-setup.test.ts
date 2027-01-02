// @vitest-environment jsdom

import type { evalInObsidian } from 'obsidian-integration-testing';
import type { beforeAll } from 'vitest';

import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

const mocks = vi.hoisted(() => ({
  beforeAll: vi.fn<typeof beforeAll>(),
  evalInObsidian: vi.fn<typeof evalInObsidian>(),
  inject: vi.fn<(key: string) => unknown>()
}));
vi.mock('obsidian-integration-testing', () => ({ evalInObsidian: mocks.evalInObsidian }));
vi.mock('vitest', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vitest')>()),
  beforeAll: mocks.beforeAll,
  inject: mocks.inject
}));

interface NoticeClassFake {
  readonly onPileChange?: (pile: unknown) => void;
  readonly updatePile?: () => void;
}

// Without the statics it is the class of Obsidian before 1.16.0.
let noticeClass: NoticeClassFake = {};

const popoutDocument = document.implementation.createHTMLDocument();

function addNotice(noticeDocument: Document, text: string): void {
  let containerEl = noticeDocument.querySelector('.notice-container');
  if (!containerEl) {
    containerEl = noticeDocument.createElement('div');
    containerEl.className = 'notice-container';
    noticeDocument.body.append(containerEl);
  }
  const noticeEl = noticeDocument.createElement('div');
  noticeEl.className = 'notice';
  noticeEl.textContent = text;
  containerEl.append(noticeEl);
}

function getNoticeTexts(noticeDocument: Document): string[] {
  return Array.from(noticeDocument.querySelectorAll('.notice'), (noticeEl) => noticeEl.textContent);
}

/**
 * Loads the setup file as a worker does for one test file, and runs the hook it registered.
 */
async function startTestFile(): Promise<void> {
  vi.resetModules();
  mocks.beforeAll.mockClear();
  await import('./clear-leftover-notices-vitest-setup.ts');
  expect(mocks.beforeAll).toHaveBeenCalledOnce();
  const hook = mocks.beforeAll.mock.calls[0]?.[0] as () => Promise<void>;
  await hook();
}

describe('clear-leftover-notices-vitest-setup', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, '__obsidianDevToolkit');
    document.body.replaceChildren();
    popoutDocument.body.replaceChildren();
    vi.stubGlobal('activeDocument', document);
    mocks.inject.mockReset().mockImplementation((key) => key === 'temporaryVaultPath' ? '/vault' : undefined);
    mocks.evalInObsidian.mockReset().mockImplementation(async (params) => {
      // The rest the callback reads are the renderer's globals, which `jsdom` stands in for.
      return await (params.callback as (context: unknown) => Promise<never>)({ obsidianModule: { Notice: noticeClass } });
    });
    noticeClass = {};
  });

  it('should hide every notice of the pile a phone keeps, and put the listener of Obsidian back', async () => {
    const pile = [{ hide: vi.fn<() => void>() }, { hide: vi.fn<() => void>() }];
    const onPileChange = vi.fn<(pile: unknown) => void>();
    noticeClass = {
      onPileChange,
      updatePile(): void {
        noticeClass.onPileChange?.(pile);
      }
    };
    await startTestFile();
    expect(pile.map((notice) => notice.hide.mock.calls.length)).toEqual([0, 0]);

    await startTestFile();
    expect(pile.map((notice) => notice.hide.mock.calls.length)).toEqual([1, 1]);
    expect(noticeClass.onPileChange).toBe(onPileChange);
    expect(onPileChange).not.toHaveBeenCalled();
  });

  it('should keep the notices of the startup for the first test file', async () => {
    addNotice(document, 'Startup');
    await startTestFile();
    expect(getNoticeTexts(document)).toEqual(['Startup']);
  });

  it('should clear the notices before every later test file, and keep their container', async () => {
    await startTestFile();
    addNotice(document, 'First file');
    await startTestFile();
    expect(getNoticeTexts(document)).toEqual([]);
    expect(document.querySelector('.notice-container')).not.toBeNull();

    addNotice(document, 'Second file');
    await startTestFile();
    expect(getNoticeTexts(document)).toEqual([]);
  });

  it('should clear the notices of a popout window that has the focus, and of the main window', async () => {
    await startTestFile();
    addNotice(document, 'Main');
    addNotice(popoutDocument, 'Popout');
    vi.stubGlobal('activeDocument', popoutDocument);
    await startTestFile();
    expect(getNoticeTexts(document)).toEqual([]);
    expect(getNoticeTexts(popoutDocument)).toEqual([]);
  });

  it('should keep what the harness plugin published in the same namespace', async () => {
    const obsidianLibModule = {};
    Reflect.set(window, '__obsidianDevToolkit', { obsidianLibModule });
    await startTestFile();
    expect(Reflect.get(window, '__obsidianDevToolkit')).toEqual({ hasTestFileStarted: true, obsidianLibModule });
  });

  it.each([
    { provided: { setupError: {}, temporaryVaultPath: '/vault' }, title: 'the global setup failed' },
    { provided: {}, title: 'the global setup provides no vault' }
  ])('should not reach for Obsidian when $title', async ({ provided }) => {
    mocks.inject.mockImplementation((key) => Reflect.get(provided, key));
    await startTestFile();
    expect(mocks.evalInObsidian).not.toHaveBeenCalled();
  });

  it('should log a failure instead of failing the test file', async () => {
    const error = new Error('The window is gone');
    mocks.evalInObsidian.mockRejectedValue(error);
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    await startTestFile();
    expect(warn).toHaveBeenCalledExactlyOnceWith('Could not clear the notices of the earlier test files.', error);
  });
});
