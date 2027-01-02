/**
 * @file
 *
 * Preloaded with `node --import` by `pack-smoke-options.test.ts`, so a process sees this package as a project that
 * installed it does, without an install or a build:
 *
 * - An optional peer is missing, for this package and for every dependency alike, unless a dependency installs it
 *   (`installedOptionalPeers`).
 * - A module of `dist/lib/esm` is its source in `src`, so a bin runs the code of the working tree.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';

import { PACK_SMOKE_OPTIONS } from './pack-smoke-options.ts';

interface PackageJson {
  readonly peerDependenciesMeta: Readonly<Record<string, PeerDependencyMeta>>;
}

interface PeerDependencyMeta {
  readonly optional?: boolean;
}

const packageJson = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'package.json'), 'utf-8')) as PackageJson;
const installedOptionalPeers = new Set<string>(PACK_SMOKE_OPTIONS.installedOptionalPeers.map((peer) => peer.name));
const missingPeers = Object.entries(packageJson.peerDependenciesMeta)
  .filter(([name, meta]) => meta.optional === true && !installedOptionalPeers.has(name))
  .map(([name]) => name);

registerHooks({
  resolve(specifier, context, nextResolve) {
    const missingPeer = missingPeers.find((name) => specifier === name || specifier.startsWith(`${name}/`));
    if (missingPeer !== undefined) {
      // A dependency that tries an optional package recognizes its absence by this code, which differs per loader.
      const code = context.conditions.includes('require') ? 'MODULE_NOT_FOUND' : 'ERR_MODULE_NOT_FOUND';
      throw Object.assign(new Error(`Cannot find package '${missingPeer}', an optional peer`), { code });
    }

    return nextResolve(specifier.replace(/^\.\.\/dist\/lib\/esm\/(?<modulePath>.+)\.mjs$/u, '../src/$<modulePath>.ts'), context);
  }
});
