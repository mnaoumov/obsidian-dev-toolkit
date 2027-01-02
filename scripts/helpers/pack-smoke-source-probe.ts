/**
 * @file
 *
 * Imports the modules named in its arguments and prints, as JSON on the last line, why each one that failed did.
 * `pack-smoke-options.test.ts` runs it under `pack-smoke-source-hooks.ts`.
 */

import process from 'node:process';
import { pathToFileURL } from 'node:url';

const [, , ...modulePaths] = process.argv;
const failures: Record<string, string> = {};

for (const modulePath of modulePaths) {
  try {
    await import(pathToFileURL(modulePath).href);
  } catch (error) {
    failures[modulePath] = error instanceof Error ? error.message : String(error);
  }
}

// A module may leave a handle open, so the process is ended here, once the output is written.
process.stdout.write(`\n${JSON.stringify(failures)}\n`, () => {
  process.exit(0);
});
