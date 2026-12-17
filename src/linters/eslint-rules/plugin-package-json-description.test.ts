import { RuleTester } from 'eslint';
import { join } from 'node:path';
import {
  describe,
  it
} from 'vitest';

import { jsonPlugin } from './manifest-helpers.ts';
import {
  MESSAGE_ID_PLUGIN_PACKAGE_DESCRIPTION,
  pluginPackageJsonDescription
} from './plugin-package-json-description.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const FIXTURES_FOLDER = join(import.meta.dirname, '..', '..', '..', 'test-fixtures', 'plugin-readme-description');
const PLUGIN_PACKAGE_JSON = join(FIXTURES_FOLDER, 'failing', 'package.json');
const NON_PLUGIN_PACKAGE_JSON = join(FIXTURES_FOLDER, 'package.json');

const ruleTester = new RuleTester({
  language: 'json/json',
  plugins: { json: jsonPlugin }
});

ruleTester.run('plugin-package-json-description', pluginPackageJsonDescription, {
  invalid: [
    {
      code: '{ "name": "obsidian-sample", "description": "Renames notes.", "private": true }',
      errors: [{ line: 1, messageId: MESSAGE_ID_PLUGIN_PACKAGE_DESCRIPTION }],
      filename: PLUGIN_PACKAGE_JSON,
      name: 'a plugin\'s package.json with a description'
    },
    {
      code: '{ "description": "" }',
      errors: [{ messageId: MESSAGE_ID_PLUGIN_PACKAGE_DESCRIPTION }],
      filename: PLUGIN_PACKAGE_JSON,
      name: 'an empty description is still a copy to remove'
    }
  ],
  valid: [
    {
      code: '{ "name": "obsidian-sample", "private": true }',
      filename: PLUGIN_PACKAGE_JSON,
      name: 'a plugin\'s package.json with no description'
    },
    {
      code: '{ "name": "@scope/library", "description": "Does library things." }',
      filename: NON_PLUGIN_PACKAGE_JSON,
      name: 'a published package keeps its npm description'
    },
    {
      code: '[]',
      filename: PLUGIN_PACKAGE_JSON,
      name: 'a document that is not an object'
    }
  ]
});
