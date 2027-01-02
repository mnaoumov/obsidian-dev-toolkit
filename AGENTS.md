# AGENTS.md

## Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-dev-toolkit/issues/new/choose), not as blank issues.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-dev-toolkit/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the version you used and your operating system.

## Project overview

`@mnaoumov/obsidian-dev-toolkit` — Tooling for Obsidian plugin development: the plugin builder for `esbuild`, `vite`, rollup, `webpack` and parcel, shared ESLint/Vitest configs, demo vaults and the release script.

- It is tooling: all of `src/` is linted as scripts, and `obsidianmd/no-nodejs-modules` and `obsidianmd/regex-lookbehind` are off for it (`scripts/eslint-config.ts`). The repository has no `manifest.json` and needs none: since `eslint-plugin-obsidianmd` 0.5.0 a missing one is silent.
- **Its own scripts import `../src/*.ts`, never the package by name**, as in `@mnaoumov/typescript-dev-toolkit`.
- **Interface and object-type-alias properties are readonly by default**, through `typescript-dev-toolkit/readonly-interface-members` from `@mnaoumov/typescript-dev-toolkit` 4.0.0. Genuine mutable state (build lifecycle flags, scanner state, release-edited manifests and test doubles) keeps a property-level disable with the mutation explained; do not disable the rule for a whole interface or file.
- **Bare keyword bindings use a `$` prefix**, through `typescript-dev-toolkit/no-keyword-identifiers` from `@mnaoumov/typescript-dev-toolkit` 5.0.0. Use `$module` and `$event` for bindings while preserving property names, import/export contracts and generated runtime code; the rule offers scope-aware suggestions rather than autofixes.

## Topic files: read one before the work it names

This file holds only what every edit needs. The rest is in `docs/agents/`. When a line below matches your work, read its file before you start.

Dependencies and layout:

- **Before you add, move, update or widen a dependency or a peer range, import an optional peer, or fix `npm audit` and `npm ci` findings:** [dependencies.md](./docs/agents/dependencies.md). After installing a new major, or any update of `@mnaoumov/typescript-dev-toolkit`, run `npm dedupe` first
- **Before you change how a script, a test or `tsconfig.json` resolves this package or a sibling `@mnaoumov/*` package:** [standalone-layout.md](./docs/agents/standalone-layout.md)

Lint:

- **Before you change a shared config (`ESLint`, `markdownlint`, `dprint`, `stylelint`), `runtimeFloor`, the `.env.example` check, or how `templates/` and demo-vault setup code are linted:** [shared-lint-config.md](./docs/agents/shared-lint-config.md)
- **Before you add or change a lint rule, or answer a report of one, read the file of its area:**
  - `GitHub` workflow files: [lint-rules-workflows.md](./docs/agents/lint-rules-workflows.md)
  - Markdown, the plugin README, tool, plugin and command names, the plugin description, mobile screenshots: [lint-rules-markdown.md](./docs/agents/lint-rules-markdown.md)
  - notices, UI elements and text, translations: [lint-rules-ui.md](./docs/agents/lint-rules-ui.md)
  - Obsidian API, internals, windows, views, components, Node builtins, patches, vault walks: [lint-rules-obsidian-api.md](./docs/agents/lint-rules-obsidian-api.md)
  - `manifest.json`, deprecated plugins, community commands, path lists, per-note settings, replaced core commands, workaround canaries: [lint-rules-plugin-conventions.md](./docs/agents/lint-rules-plugin-conventions.md)
  - `no-over-cap-wait-in-eval-in-obsidian`: [notices-and-waits.md](./docs/agents/notices-and-waits.md)

Build:

- **Before you change a bundler adapter, a build option or feature, or the minification or size of `main.js`:** [bundlers.md](./docs/agents/bundlers.md). Then run `npm run test:integration`, and `npm run test:integration:obsidian` by hand, since CI has no Obsidian
- **When a production build fails the mobile load check, or before you change that check:** [mobile-load-check.md](./docs/agents/mobile-load-check.md)
- **Before you change a `build:*` step, the barrels, `templates/` or the two plugins shipped in `dist/`, or add a command to `bin/`:** [build-output.md](./docs/agents/build-output.md)
- **Before you change a function that is serialized into the emitted banner (`preprocess-plugin.ts`), or let `lint:fix` touch one:** [banner-functions.md](./docs/agents/banner-functions.md) (L15)
- **Before you add a module that uses a Node builtin, `window.electron` or a mobile-only API, or name its test:** [platform-only-modules.md](./docs/agents/platform-only-modules.md) (L5). Such a module takes a `desktop-` or `mobile-` file name prefix, and importing it must be safe on both platforms
- **Before you change vault deployment, the `reload` option, the debugging commands or `deploy-to-device`:** [dev-loop.md](./docs/agents/dev-loop.md)

Tests:

- **When a unit test times out, a mock does not apply, a global is missing or cannot be stubbed, or a test log shows only totals or none; and before you change `vitest.config.ts`:** [unit-tests.md](./docs/agents/unit-tests.md)
- **Before you change what a plugin's tests run on (the `Vitest` and `Jest` configs, released plugins, seeded data, `WebdriverIO`, `obsidian-test`, the performance corpus):** [plugin-test-runners.md](./docs/agents/plugin-test-runners.md)
- **Before you write an integration test that waits, or that asserts on a notice:** [notices-and-waits.md](./docs/agents/notices-and-waits.md) (L16)

Release, docs and the rest:

- **Before you release this package:** [releasing.md](./docs/agents/releasing.md)
- **Before you change a reusable workflow in `.github/workflows/obsidian-plugin-*.yml` or `release:ci`:** [release-workflows.md](./docs/agents/release-workflows.md). Every plugin calls them, so renaming one or removing an input breaks callers
- **Before you change `updateVersion`, a release guard, the `minAppVersion` policy or the reproducible build check:** [plugin-release.md](./docs/agents/plugin-release.md)
- **Before you change `check-plugin` or `update-workflow-pins`:** [check-plugin.md](./docs/agents/check-plugin.md)
- **Before you change `buildPluginDocsSite` or how a demo-vault note becomes a page:** [plugin-docs-site.md](./docs/agents/plugin-docs-site.md)
- **Before you change this package's own site, a snippet in a guide, or a check on the guides:** [own-docs-site.md](./docs/agents/own-docs-site.md)
- **Before you change `plugins/`, `.claude-plugin/`, or a guide's command, flag or heading that a skill repeats:** [agent-skills.md](./docs/agents/agent-skills.md)
- **Before you change the film recorder or `encode-demo-films`:** [demo-films.md](./docs/agents/demo-films.md)
- **Before you change what a plugin's own `scripts/*.ts` and root config files look like:** [consumer-scripts.md](./docs/agents/consumer-scripts.md)

**New text goes into a topic file, never here.** A new topic gets a line above in the same commit. An agent loads this whole file into every session, so it stays under 40000 characters.

## Commands

Every script is a thin entry point under `scripts/`, run with plain `node` (24.12 or newer, `devEngines.runtime` in `package.json`), over the shared tooling in `@mnaoumov/typescript-dev-toolkit` (and `@mnaoumov/obsidian-dev-toolkit` for an Obsidian package).

- `npm run check:dependencies` — every `npm audit` advisory and every `npm warn` line of `npm ci --dry-run` fails it. It needs the network.
- `npm run gate` — **the branch gate: run it before committing.** It is the same code `npm run release` runs as its release preflight: the lockfile check, `check:dependencies`, `format:check`, `spellcheck`, `lint:md`, `build`, `lint`, `find-overexposed`, `test:coverage`. `npm run gate -- --no-build` skips the build when the output is current. CI (`.github/workflows/ci.yml`) runs the whole gate.
- `npm run build` — every `build:*` step this package defines, in order (`scripts/build.ts`).
- `npm test` / `npm run test:coverage` / `npm run test:watch` — the unit tests; `test:coverage` holds all four thresholds at 100%. Arguments after `--` reach `vitest`, so `npm test -- src/foo.test.ts` runs that one file.
- `npm run test:integration` — builds the fixture plugin with every bundler adapter and loads each result as Obsidian would (`npm run gate '--' --integration` includes it).
- `npm run test:integration:obsidian` — loads the same builds in a real desktop Obsidian through `obsidian-integration-testing`; local only, since CI has no Obsidian.
- `npm run test:integration:obsidian:android` — the same suite in Obsidian Mobile on the `obsidian_test` AVD, through the Appium transport (project `obsidian-android-integration-tests`; the harness starts Appium and the emulator). Local only, and one Android run at a time on the machine.
- `npm run lint` / `npm run lint:fix` — `ESLint`. A warning fails it. `ESLint` is type-aware and reads the generated barrels, so build first on a fresh clone.
- `npm run lint:md` / `npm run lint:md:fix`, `npm run format` / `npm run format:check`, `npm run spellcheck` — `markdownlint` (with the soft-break rule on: every paragraph is one physical line), `dprint` and `cspell`.
- `npm run docs:build` / `npm run docs:dev` / `npm run docs:preview` — this package's documentation site, with a check of every link.
- `npm run docs:check-snippets` — type-checks every fenced `ts` / `js` block of the guides against `src/`.
- `npm run commit` — a guided Conventional-Commits message.
- `npm run release '--' <type> [--no-changelog-editing]` — the release. Quote the `--` in `PowerShell`.

## Commits

Conventional Commits, enforced by `commitlint` in the `commit-msg` hook, which also refuses a header the spellchecker rejects. The `pre-commit` hook runs `nano-staged`: spellcheck, `lint:fix`, `format` and `lint:md:fix` on the staged files. Set `NANO_STAGED=0` in a gitignored `.env` to skip it.

## Carried over from obsidian-dev-utils

These sections were written in the `obsidian-dev-utils` workspace, where this package lived until it moved here with its history, and they still govern it. "This repository" or "this library" in them means that workspace; a path of another package is written `mnaoumov/<package>:<path>`, the file in that package's own repository.

The same holds for [banner-functions.md](./docs/agents/banner-functions.md), [build-output.md](./docs/agents/build-output.md), [consumer-scripts.md](./docs/agents/consumer-scripts.md), [notices-and-waits.md](./docs/agents/notices-and-waits.md), [platform-only-modules.md](./docs/agents/platform-only-modules.md) and [unit-tests.md](./docs/agents/unit-tests.md).

### File Structure

Every source file follows this pattern:

```typescript
/**
 * @file
 *
 * Brief description of module purpose.
 */

import type { SomeType } from './some-module.ts';

import { something } from './other-module.ts';

export function myFunction(param: Type): ReturnType {
  // ...
}
```

### Naming

- Directories: kebab-case (e.g., `script-utils/bundlers/esbuild-impl`, `test-runners`)
- **Exception:** `constructors/` files use camelCase matching the exported function name (e.g., `getDomEventsHandlersConstructor.ts`), mirroring the `obsidian-typings` Constructors convention
- **An `Async` suffix disambiguates, it does NOT mean "this returns a promise".** Add it only when a synchronous counterpart of the same name already exists and would otherwise collide. Being `async` is never on its own a reason for the suffix — measured 2026-07-31, ~18 suffixed members against ~179 async members without one, and **every** established use resolves a name collision: `onloadAsync` (Obsidian's `onload`), `hideAsync`, `triggerAsync`/`tryTriggerAsync`, `createDivAsync`/`createElAsync`/… (Obsidian's sync `createDiv`/`createEl`), `setTimeoutAsync`/`requestAnimationFrameAsync`/`setImmediateAsync`/ `nextTickAsync` (the callback-based globals), `replaceAllAsync` (`String.replaceAll`), `noopAsync` (`noop`). (`invokeAsyncSafely` is not a counter-example — its `Async` is mid-name, describing what it invokes.) A `*Params` interface is named after its method, so it follows the method either way.

### Documentation

- Every exported function/class requires JSDoc with `@param` and `@returns` tags
- Every file requires a `@file` JSDoc comment at the top
- Test files and mock files are exempt from documentation requirements

### Imports

- Sorted alphabetically (enforced by `eslint-plugin-perfectionist`)
- Always include `.ts` extension in relative imports

### Unit tests

- `Vitest` with explicit imports (globals: false) — always import `describe`, `it`, `expect`, etc. from `'vitest'`
- Test environment: `node` by default; use `// @vitest-environment jsdom` directive for browser tests
- Coverage provider: v8
