import { sleep } from '@mnaoumov/typescript-lib/async';
import {
  mkdtemp,
  rm,
  writeFile
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

import type { AssertMainJsLoadsOnMobileParams } from './obsidian-plugin-mobile-load-check.ts';

import {
  assertMainJsLoadsOnMobile,
  assertMobileLoadableBundle
} from './obsidian-plugin-mobile-load-check.ts';

const BUNDLE_PATH = 'dist/integration-test-plugin/main.js';
const NODE_ONLY_BUNDLE = '"use strict"; var { randomFillSync } = require("crypto");';

function loadBundle(bundleSource: string): void {
  assertMobileLoadableBundle({
    bundlePath: BUNDLE_PATH,
    bundleSource
  });
}

describe('assertMobileLoadableBundle', () => {
  it('accepts a bundle whose top level touches nothing platform-only', () => {
    expect(() => {
      loadBundle('"use strict"; var answer = 42; module.exports = { answer };');
    }).not.toThrow();
  });

  it('accepts a bundle whose top level reads an Obsidian external, which mobile does provide', () => {
    expect(() => {
      loadBundle('"use strict"; var Plugin = require("obsidian").Plugin; module.exports = class extends Plugin {};');
    }).not.toThrow();
  });

  it('accepts a bundle whose top level branches on the renderer-shaped process, the way `debug` does', () => {
    expect(() => {
      loadBundle('"use strict"; if (typeof process === "undefined" || process.type === "renderer") { module.exports = {}; } else { require("util").deprecate(); }');
    }).not.toThrow();
  });

  it('accepts a bundle that reaches a Node builtin only on demand, which is the shape a cross-platform module has to take', () => {
    expect(() => {
      loadBundle('"use strict"; module.exports = { extract: function () { var { randomFillSync } = require("crypto"); return randomFillSync; } };');
    }).not.toThrow();
  });

  it('accepts a top level that uses the globals a webview and Obsidian provide', () => {
    expect(() => {
      loadBundle(
        '"use strict"; class Card extends HTMLElement {} customElements.define("x-card", Card);'
          + ' var url = new URL("https://example.com"); var bytes = new TextEncoder().encode(url.host);'
          + ' var stored = localStorage.getItem("key"); var day = moment(); var div = createDiv();'
          + ' var agent = "ua: " + navigator.userAgent; var cores = +navigator.hardwareConcurrency; var href = String(location.href);'
          + ' module.exports = { agent, bytes, day, div, href, cores, stored, same: window === globalThis && self === global };'
      );
    }).not.toThrow();
  });

  it('accepts a top level that listens on window, which a webview\'s window does as an EventTarget', () => {
    expect(() => {
      loadBundle(
        '"use strict"; var seen = [];'
          + ' window.addEventListener("error", function (event) { seen.push(event.type); });'
          + ' addEventListener("unhandledrejection", function () {});'
          + ' window.dispatchEvent(new Event("error"));'
          + ' if (seen.join() !== "error") { throw new Error("listener not called"); }'
          + ' if (!(window instanceof Window) || !(window instanceof EventTarget)) { throw new Error("not a Window"); }'
          + ' window.removeEventListener("error", function () {});'
      );
    }).not.toThrow();
  });

  it('takes the browser branch of a top level that tells a browser from Node, as `eruda` does', () => {
    expect(() => {
      loadBundle(
        '"use strict"; var isBrowser = typeof window == "object" && typeof document == "object" && document.nodeType === 9;'
          + ' if (!isBrowser) { process.on("uncaughtException", function () {}); }'
          + ' if (!(document instanceof Document) || activeDocument !== document || activeWindow !== window) { throw new Error("not a webview"); }'
          + ' if (typeof navigator !== "object" || typeof localStorage !== "object" || typeof location !== "object") { throw new Error("not objects"); }'
          + ' var body = document.body; var stored = localStorage.getItem("key"); module.exports = { body, stored };'
      );
    }).not.toThrow();
  });

  it('gives a stand-in every member, constructs it, and keeps it from looking like a thenable', () => {
    expect(() => {
      loadBundle(
        '"use strict"; var Plugin = require("obsidian").Plugin; var instance = new Plugin();'
          + ' if (!("anything" in instance)) { throw new Error("missing member"); }'
          + ' if (instance.then !== undefined) { throw new Error("thenable"); }'
      );
    }).not.toThrow();
  });

  it('accepts a top level that inspects the DOM prototypes the way `Svelte` 5 does at load', () => {
    expect(() => {
      loadBundle(
        '"use strict"; var getDescriptor = Object.getOwnPropertyDescriptor;'
          + ' var firstChild = getDescriptor(Node.prototype, "firstChild").get; var nextSibling = getDescriptor(Node.prototype, "nextSibling").get;'
          + ' if (typeof firstChild !== "function" || typeof nextSibling !== "function") { throw new Error("no getter"); }'
          + ' if (!Object.isExtensible(Element.prototype) || !Object.isExtensible(Text.prototype)) { throw new Error("frozen"); }'
          + ' var CLASS = Symbol("class"); Element.prototype[CLASS] = undefined; Element.prototype.__e = undefined; Text.prototype[CLASS] = undefined;'
          + ' if (!(Text.prototype instanceof CharacterData) || !(HTMLElement.prototype instanceof Node) || !(Comment.prototype instanceof Node)) { throw new Error("hierarchy"); }'
          + ' if (Text.name !== "Text" || Node.TEXT_NODE !== 3 || Node.prototype.ELEMENT_NODE !== 1) { throw new Error("shape"); }'
          + ' if (typeof HTMLTemplateElement.prototype.cloneNode !== "function" || !("content" in HTMLTemplateElement.prototype)) { throw new Error("members"); }'
          + ' var text = new Text(); text.data = "ignored"; if (text.firstChild !== null || text.data !== null) { throw new Error("accessor"); }'
          + ' if (typeof text.cloneNode().anything !== "function") { throw new Error("method"); }'
          + ' var event = new KeyboardEvent("keydown"); if (!(event instanceof Event) || event.type !== "keydown") { throw new Error("event"); }'
      );
    }).not.toThrow();
  });

  it('keeps what one check writes onto a DOM prototype out of the next one', () => {
    loadBundle('"use strict"; Object.defineProperty(Element.prototype, "marker", { value: 1 });');
    expect(() => {
      loadBundle('"use strict"; if ("marker" in Element.prototype) { throw new Error("leaked"); } Object.defineProperty(Element.prototype, "marker", { value: 2 });');
    }).not.toThrow();
  });

  it('lets a bundle define the same property on two stand-ins and read back what it defined', () => {
    expect(() => {
      loadBundle(
        '"use strict"; var CLASS = Symbol("class");'
          + ' Object.defineProperty(customElements, CLASS, { value: 1 }); Object.defineProperty(document, CLASS, { value: 2 });'
          + ' if (customElements[CLASS] !== 1 || document[CLASS] !== 2) { throw new Error("not read back"); }'
          + ' if (typeof document.prototype !== "function" || typeof document.length !== "function") { throw new Error("stand-in"); }'
      );
    }).not.toThrow();
  });

  it('rejects a top level that reads Node\'s own `Buffer`, which a phone does not have', () => {
    expect(() => {
      loadBundle('"use strict"; var bytes = Buffer.from("a");');
    }).toThrow(/Buffer is not defined/);
  });

  it('rejects a bundle whose top level unpacks a Node builtin, the way `adm-zip` does', () => {
    expect(() => {
      loadBundle(NODE_ONLY_BUNDLE);
    }).toThrow(/cannot load on Obsidian mobile/);
  });

  it('names the bundle and the underlying reason, so the offending module is identifiable', () => {
    let message = '';
    try {
      loadBundle(NODE_ONLY_BUNDLE);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain(BUNDLE_PATH);
    expect(message).toContain('Cannot destructure property');
    expect(message).toContain('randomFillSync');
    expect(message).toContain('isDesktopOnly');
    expect(message).toContain('shouldCheckMobileLoad: false');
  });

  describe('what the bundle opens through the host globals', () => {
    const LEAKY_TOP_LEVEL = 'var channel = new MessageChannel(); channel.port1.onmessage = function () {};'
      + ' var broadcast = new BroadcastChannel("leak"); broadcast.onmessage = function () {};'
      + ' setInterval(function () {}, 1000); setTimeout(function () {}, 60000);';

    function countActiveResources(): Record<string, number> {
      const counts: Record<string, number> = {};
      for (const resource of process.getActiveResourcesInfo()) {
        counts[resource] = (counts[resource] ?? 0) + 1;
      }
      return counts;
    }

    // A closed port leaves `getActiveResourcesInfo()` only once the event loop has turned, so the count is polled.
    const SETTLE_BUDGET_IN_MILLISECONDS = 2000;
    const SETTLE_POLL_IN_MILLISECONDS = 10;

    function countLeaks(before: Record<string, number>): Record<string, number> {
      const after = countActiveResources();
      const leaks: Record<string, number> = {};
      for (const resource of ['MessagePort', 'Timeout']) {
        const leaked = (after[resource] ?? 0) - (before[resource] ?? 0);
        if (leaked > 0) {
          leaks[resource] = leaked;
        }
      }
      return leaks;
    }

    async function expectNoLeak(before: Record<string, number>): Promise<void> {
      const deadline = Date.now() + SETTLE_BUDGET_IN_MILLISECONDS;
      // Sleep before the first count too, so a microtask the bundle queued has run by then.
      do {
        await sleep({ milliseconds: SETTLE_POLL_IN_MILLISECONDS });
      } while (Object.keys(countLeaks(before)).length > 0 && Date.now() < deadline);
      expect(countLeaks(before)).toEqual({});
    }

    it('closes the ports and channels and clears the timers once the check passes, so the build can exit', async () => {
      const before = countActiveResources();
      loadBundle(`"use strict"; ${LEAKY_TOP_LEVEL} if (MessageChannel.name !== "MessageChannel") { throw new Error("name"); }`);
      await expectNoLeak(before);
    });

    it('cleans up when the check fails too', async () => {
      const before = countActiveResources();
      expect(() => {
        loadBundle(`"use strict"; ${LEAKY_TOP_LEVEL} throw new Error("late failure");`);
      }).toThrow(/late failure/);
      await expectNoLeak(before);
    });

    it('closes what a queued microtask opens after the check is over', async () => {
      const before = countActiveResources();
      loadBundle(`"use strict"; Promise.resolve().then(function () { ${LEAKY_TOP_LEVEL} });`);
      await expectNoLeak(before);
    });
  });

  it('reports a thrown non-error value as it is', () => {
    expect(() => {
      loadBundle('throw "plain string";');
    }).toThrow(/plain string/);
  });
});

describe('assertMainJsLoadsOnMobile', () => {
  type CheckOverrides = Pick<AssertMainJsLoadsOnMobileParams, 'isProductionBuild' | 'shouldCheckMobileLoad'>;
  let distFolder = '';
  let mainJsPath = '';

  beforeEach(async () => {
    distFolder = await mkdtemp(join(tmpdir(), 'obsidian-plugin-mobile-load-check-'));
    mainJsPath = join(distFolder, 'main.js');
  });

  afterEach(async () => {
    await rm(distFolder, { force: true, recursive: true });
  });

  async function check(overrides: Partial<CheckOverrides> = {}): Promise<void> {
    await assertMainJsLoadsOnMobile({ distFolder, isProductionBuild: true, mainJsPath, shouldCheckMobileLoad: true, ...overrides });
  }

  async function writeManifest(contents: string): Promise<void> {
    await writeFile(join(distFolder, 'manifest.json'), contents, 'utf-8');
  }

  it('fails a production main.js of a plugin that is not desktop-only', async () => {
    await writeFile(mainJsPath, NODE_ONLY_BUNDLE, 'utf-8');
    await writeManifest(JSON.stringify({ id: 'sample', isDesktopOnly: false }));

    await expect(check()).rejects.toThrow(/cannot load on Obsidian mobile/);
  });

  it('checks a main.js whose manifest is missing or unreadable, since Obsidian reads either as not desktop-only', async () => {
    await writeFile(mainJsPath, NODE_ONLY_BUNDLE, 'utf-8');
    await expect(check()).rejects.toThrow(/cannot load on Obsidian mobile/);

    await writeManifest('{ not json');
    await expect(check()).rejects.toThrow(/cannot load on Obsidian mobile/);
  });

  it('accepts a production main.js that loads on mobile', async () => {
    await writeFile(mainJsPath, '"use strict"; module.exports = {};', 'utf-8');

    await expect(check()).resolves.toBeUndefined();
  });

  it('skips a desktop-only plugin, a development build, a turned-off check and a missing main.js', async () => {
    await expect(check()).resolves.toBeUndefined();

    await writeFile(mainJsPath, NODE_ONLY_BUNDLE, 'utf-8');
    await expect(check({ isProductionBuild: false })).resolves.toBeUndefined();
    await expect(check({ shouldCheckMobileLoad: false })).resolves.toBeUndefined();

    await writeManifest(JSON.stringify({ id: 'sample', isDesktopOnly: true }));
    await expect(check()).resolves.toBeUndefined();
  });
});
