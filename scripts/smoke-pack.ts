/**
 * @file
 *
 * Packs this package, installs the tarball into an empty project, loads every exported module as ESM and as CommonJS,
 * and runs the bins. Run it after `npm run build`.
 */

import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';
import { smokePack } from '@mnaoumov/typescript-dev-toolkit/pack-smoke';

import { PACK_SMOKE_OPTIONS } from './helpers/pack-smoke-options.ts';

await wrapCliTask(() => smokePack(PACK_SMOKE_OPTIONS));
