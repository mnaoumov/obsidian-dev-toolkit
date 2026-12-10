/**
 * @file
 *
 * Integration test harness plugin.
 *
 * Imports the entire `@mnaoumov/obsidian-lib` library and exposes it as a strongly
 * typed namespace on `window.__obsidianDevToolkit.obsidianLibModule`, this package's one `window` namespace. This
 * allows `evalInObsidian` callbacks to access any part of the library.
 *
 * It does not go in the harness's `window.__obsidianIntegrationTesting`: the harness replaces that object whole
 * whenever it re-bootstraps, and clears its fixture record after each test, while the library is published once,
 * when the plugin loads.
 */

/// <reference path="./global.d.ts" />

// eslint-disable-next-line import-x/no-namespace -- Need entire module.
import * as obsidianLib from '@mnaoumov/obsidian-lib';

import { Plugin } from 'obsidian';

/**
 * Minimal plugin that exposes the entire `@mnaoumov/obsidian-lib` library for integration testing.
 */
export default class IntegrationTestPlugin extends Plugin {
  public override onload(): void {
    window.__obsidianDevToolkit ??= {};
    window.__obsidianDevToolkit.obsidianLibModule = obsidianLib;
  }

  public override onunload(): void {
    const namespace = window.__obsidianDevToolkit;
    if (!namespace) {
      return;
    }
    delete namespace.obsidianLibModule;
    if (Object.keys(namespace).length === 0) {
      delete window.__obsidianDevToolkit;
    }
  }
}
