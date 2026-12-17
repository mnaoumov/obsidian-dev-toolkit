/**
 * @file
 *
 * ESLint rule: plugin-package-json-description
 *
 * An Obsidian plugin's `package.json` carries no `description`. A plugin is never published to `npm`, so no registry
 * and no page shows that copy, and it can only go stale beside `manifest.json` `description`, which the community
 * directory and Obsidian's plugin browser show.
 *
 * Only a `package.json` beside a `manifest.json` and a `src/main.ts` counts as a plugin's. A published package keeps
 * its `description`, which is its `npm` description.
 *
 * Runs on the `@eslint/json` `json/json` language; see `manifest-helpers.ts` for why the AST is Momoa rather than
 * ESTree. No autofix: removing a JSON member also needs its comma removed, which `dprint` does not restore.
 */

import type { Rule } from 'eslint';

import { dirname } from 'node:path';

import { isPluginRoot } from '../plugin-description.ts';
import {
  findManifestMember,
  getManifestObject,
  toReportNode
} from './manifest-helpers.ts';

/**
 * Message ID reported when a plugin's `package.json` has a `description`.
 */
export const MESSAGE_ID_PLUGIN_PACKAGE_DESCRIPTION = 'pluginPackageDescription';

/**
 * ESLint rule reporting a `description` in an Obsidian plugin's `package.json`.
 */
export const pluginPackageJsonDescription: Rule.RuleModule = {
  create(context) {
    return {
      Document(node: unknown): void {
        if (!isPluginRoot(dirname(context.filename))) {
          return;
        }

        const packageObject = getManifestObject(node);
        if (!packageObject) {
          return;
        }

        const member = findManifestMember(packageObject, 'description');
        if (!member) {
          return;
        }

        context.report({
          messageId: MESSAGE_ID_PLUGIN_PACKAGE_DESCRIPTION,
          node: toReportNode(member)
        });
      }
    };
  },
  meta: {
    docs: {
      description: 'Disallow a `description` in an Obsidian plugin\'s `package.json`, which `manifest.json` holds'
    },
    messages: {
      [MESSAGE_ID_PLUGIN_PACKAGE_DESCRIPTION]: 'Remove `description`: a plugin is never published to `npm`, so its one description is `manifest.json` `description`.'
    },
    schema: [],
    type: 'problem'
  }
};
