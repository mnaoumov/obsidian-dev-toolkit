---
name: lint
description: Lint an Obsidian plugin that uses @mnaoumov/obsidian-dev-toolkit and fix the findings (`npm run lint`, `npm run lint:fix`, `npm run lint:md`, `npm run format`, `npm run spellcheck`, `npx check-plugin --scanner`). Use it when lint fails, to read and fix a rule of the shared ESLint or markdownlint config (`obsidianmd/prefer-active-doc`, `prefer-window-timers`, `prefer-create-el`, `no-nodejs-modules`, `obsidian-dev-toolkit/no-create-element`, `prefer-active-window`, `prefer-component-ex`, `deprecated-plugin-notice-only`, `prefer-for-each-window`, `prefer-view-of-type`, `no-vault-walk-before-metadata-cache-ready`, `plugin-name-as-code`, `command-name-as-code-in-ui`, `hotkey-as-code`, `tool-name-as-code`, `plugin-readme-shape`, `mobile-screenshot-status-bar`, an `es-x` runtime finding), when `lint:fix` and `format` keep undoing each other, or to see what the community directory's scanner and scorecard will report and fix it. Not for build or mobile-load failures (build), failing tests (test), manifest, `versions.json`, tag and release checks (release), or the demo vault (demo-vault).
---

# Lint an Obsidian plugin with `@mnaoumov/obsidian-dev-toolkit`

Run every command from the plugin root. The plugin name the rules know comes from `manifest.json`. Full guides: [Lint, Lint Markdown and Format](https://mnaoumov.dev/obsidian-dev-toolkit/guides/cli-commands/#lint-lint-markdown-and-format), [Check Against the Community Directory](https://mnaoumov.dev/obsidian-dev-toolkit/guides/cli-commands/#check-against-the-community-directory) and [Tool names in Markdown](https://mnaoumov.dev/obsidian-dev-toolkit/guides/getting-started/#tool-names-in-markdown).

## Which command

| Question | Command |
| --- | --- |
| Does the code pass the shared `ESLint` config? | `npm run lint` (a warning fails it too) |
| Fix what has an autofix | `npm run lint:fix`, then `npm run format`, then `npm run lint` again |
| Markdown (`README.md`, docs) | `npm run lint:md`, `npm run lint:md:fix` |
| Formatting | `npm run format:check`, `npm run format` |
| Spelling | `npm run spellcheck` |
| Everything a commit or release runs | `npm run gate` |
| What will the community directory's scanner report? | `npx check-plugin --scanner` (downloads and runs the scanner's own action: minutes, needs network) |

`ESLint` is type-aware and reads the generated files, so run `npm run build` first on a fresh clone. A project with no config of its own gets the toolkit's template copied in on the first run (`eslint.config.mts`, `.markdownlint-cli2.mjs`, `dprint.json`).

## The scanner and the scorecard

`npx check-plugin --scanner` runs the `obsidianmd/obsidian-workflows` action itself, with the scanner's own `ESLint` and `Stylelint` rulesets, so its answer is the directory's, not a copy that could drift. It exits `1` on an error; `--no-strict` reports the policy findings as warnings. The shared config already carries `eslint-plugin-obsidianmd`'s recommended rules plus the toolkit's own rules for the scorecard warnings that rule set misses, so a clean `npm run lint` is most of the way there. A finding the scanner reports and your own lint does not is a finding the directory reports too: the usual one is an `eslint-disable` comment naming a rule from a plugin the scanner does not load. Fix the code rather than disabling the rule.

## Fixing common findings

| Finding | Fix |
| --- | --- |
| `obsidianmd/prefer-active-doc` | `document.x` becomes `activeDocument.x`. |
| `obsidian-dev-toolkit/prefer-active-window` | `window.innerWidth` becomes `activeWindow.innerWidth`. Timers, animation frames, `open` and the listener methods stay on `window`. It is a suggestion, not an autofix, since it changes which window is read. |
| `obsidianmd/prefer-window-timers` | `setTimeout(...)` becomes `window.setTimeout(...)`; the same for `setInterval`, `clearTimeout`, `clearInterval`. |
| `obsidianmd/prefer-create-el`, `obsidian-dev-toolkit/no-create-element` | `document.createElement('span')` becomes `parentEl.createSpan()` (or `createDiv()`, `createEl(tag)`), on the element it goes into. The second rule reports `createElement()` on any object, `ownerDocument` and `activeDocument` included, as the scorecard does. |
| `obsidianmd/no-nodejs-modules`, `import-x/no-nodejs-modules` | A Node builtin is allowed only in a `src/**/desktop-*.ts` module. Move the code there, and reach it from the caller through a dynamic `import()` gated by `Platform.isDesktopApp`. A Node builtin itself is never loaded by a dynamic `import()` (`obsidian-dev-toolkit/no-dynamic-node-builtin-import`). |
| `obsidian-dev-toolkit/prefer-component-ex` | Extend `ComponentEx` from `@mnaoumov/obsidian-lib` instead of Obsidian's `Component`; the autofix swaps it. |
| `obsidian-dev-toolkit/deprecated-plugin-notice-only` | The plugin's `manifest.json` `description` starts with `Deprecated:`, so its release keeps only the notice pointing at its successor. Remove the command, view, event, interval, ribbon icon, status bar item, editor extension, post-processor or other feature the finding names; keep `PluginSuggestionComponent`, the notice shown once the successor is enabled and a settings tab holding only banners. |
| `obsidian-dev-toolkit/prefer-for-each-window` | Replace a `workspace.on('window-open', ...)` handler and its `window-close` bookkeeping with `forEachWindow({ app, callback, component })` from `@mnaoumov/obsidian-lib/components/all-windows-event-component`; the callback returns the window's cleanup. It also covers the main window and the pop-outs already open. |
| `obsidian-dev-toolkit/prefer-core-command-replacement-component`, `obsidian-dev-toolkit/core-command-replacement-default-off` | Take over built-in commands with `CoreCommandReplacementComponent` from `@mnaoumov/obsidian-lib/components/core-command-replacement-component`, never by patching `app.commands.findCommand` or `listCommands` or writing an `app.commands.commands` entry. The setting its `isEnabledProvider` returns defaults to `false`; the component offers the takeover to the user. |
| `obsidian-dev-toolkit/prefer-view-of-type` | `workspace.getLeavesOfType(type)[0]?.view` can be a deferred placeholder rather than the view, and a hand-rolled `.find((leaf) => !leaf.isDeferred)` misses a disabled plugin's unknown-view stand-in. Use `getLoadedViewOfType(app, type)` (or `getLoadedLeafOfType`) from `@mnaoumov/obsidian-lib/view-of-type`, `loadViewOfType` to load a deferred leaf, or `ensureLoadedViewOfType` to also create the leaf; each returns `null` (or throws, for `ensure`) instead of a placeholder, so check the call site. |
| `obsidian-dev-toolkit/no-vault-walk-before-metadata-cache-ready` | A whole-vault walk (`vault.getMarkdownFiles()`, `getFiles()`, `getAllLoadedFiles()`) started from `onload`, `onloadAsync` or an `onLayoutReady` callback runs before the metadata cache has finished indexing. Start it from `MetadataCacheReadyComponent.onMetadataCacheReady` or a `CallbackMetadataCacheReadyComponent` callback, or `await ensureMetadataCacheReady(app)` first, all from `@mnaoumov/obsidian-lib`. A walk in a command callback or an event handler is not reported. |
| `obsidian-dev-toolkit/no-bare-vault-set-config` | In an integration test, a bare `app.vault.setConfig` can be undone by a late `vault.reloadConfig` on a slow device. Use `await lib.useVaultConfig({ values })` and `restore()` it in a `finally` or `afterEach`, or `await lib.withVaultConfig({ callback, values })`, from `obsidian-integration-testing` 18.4.0+. |
| `obsidian-dev-toolkit/pages-deploy-own-job` | A workflow in `.github/workflows/` runs `actions/deploy-pages` in the job that runs `actions/upload-pages-artifact`, so the deploy can miss the artifact. Move the deploy step to its own job with `needs: <upload job>`, holding the `pages: write` and `id-token: write` permissions and the `github-pages` environment. |
| `obsidian-dev-toolkit/no-monkey-around-import` | Patch through `MonkeyAroundComponent` or `patchMethod` from `@mnaoumov/obsidian-lib`, never `monkey-around` directly. |
| `obsidian-dev-toolkit/no-bare-code-element` | Build inline code in UI with `appendCodeBlock()` from `@mnaoumov/obsidian-lib`, not `createEl('code')`. |
| `plugin-name-as-code`, `plugin-name-as-code-in-ui`, `command-name-as-code-in-ui` | A plugin name is code: backticks in comments and Markdown, `appendCodeBlock()` in UI. A command name is one code element for the whole `Plugin: Command` string. A name that is an ordinary word in your text goes in the rule's `excludedPluginNames`, never a rule turned off. |
| `command-name-as-code` (Markdown) | `npm run lint:md:fix` rewrites a bold, italic, quoted, half-coded or plain command name to one code span over the whole name, as the command palette shows it. A core command with no prefix (`Toggle bold`) counts only on a line that says `command`, `palette` or `hotkey`, or a verb that runs one (`run`, `press`, `execute`, `invoke`, `trigger`). Name commands it cannot find with `additionalCommandNames`; take a name out with `excludedCommandNames`. |
| `hotkey-as-code` (Markdown) | `npm run lint:md:fix` writes a hotkey split into one code span per key, `` `Ctrl` + `Shift` + `I` ``, as one span over the chord, `Ctrl + Shift + I`. A key joined to a mouse action (`` `Alt` + click ``) and code names joined by `+` are left alone. |
| `plugin-readme-shape` (Markdown) | The plugin's `README.md` breaks the four-audience skeleton (checked once it has a `## Quick start` section) or the demo-film markup and files. Not fixable: rewrite the part the finding names, as the Plugin README shape section of the getting-started guide describes. A plugin that needs no Debugging entry sets `{ requiresDebuggingEntry: false }` on the rule, and a plugin with no docs site sets `{ hasDocsSite: false }`. |
| `plugin-readme-description` (Markdown), `obsidian-dev-toolkit/plugin-package-json-description` | The README's one-line description under the H1 must say what `manifest.json` `description` says (code spans, emphasis and links are allowed around it); rewrite whichever is worse, the manifest being what the community directory shows. A plugin's `package.json` carries no `description`: remove it. |
| `mobile-screenshot-status-bar` (Markdown) | A committed `images/screenshots/screenshot-mobile-*.png` still holds the live Android status bar (clock at the left, icons at the right) in its top 48 px. Not fixable: run the device frame through `paintOutStatusBar` from `obsidian-integration-testing` and capture it again, as the Mobile screenshots section of the getting-started guide describes. A frame it misreads goes in `{ excludedFiles: [...] }`. |
| `no-user-facing-frontmatter` (Markdown and `ESLint`) | Text a user reads says properties, as Obsidian does: rewrite the sentence around it, and give a setting label `Properties ...`. `frontmatter` stays in code spans and code, for the raw YAML block, in the two plugin names about the YAML, in the once-per-text gloss "properties (the YAML `frontmatter` at the top of the note)", and in a setting description that also says properties. Text really about the raw YAML goes in the rule's `allowedPhrases`; the Markdown rule also takes `excludedFiles`. Not fixable. |
| `tool-name-as-code` (Markdown) | `npm run lint:md:fix` wraps the name in backticks. Extend the list with `additionalToolNames`, narrow it with `excludedToolNames`. |
| `obsidian-dev-toolkit/no-split-sentence-locale-keys` | One translation key per sentence with a named placeholder, not `part1` / `part2`; place an element with `tFragment()`. |
| An `es-x/no-...` finding | The builtin is newer than the plugin's `runtimeFloor` (default `es2022`). Use an older equivalent, or raise the floor where every target runtime has it. |
| `typescript-dev-toolkit/readonly-interface-members` | Mark the property `readonly`; genuinely mutable state keeps a disable on that property with the reason. |
| `typescript-dev-toolkit/no-keyword-identifiers` | Rename a binding such as `module` or `event` to `$module` / `$event`. |
| `obsidian-dev-toolkit/workaround-canary` | A workaround marker needs an integration test titled `workaround canary <id>: ...`; see the test skill. |
| A manifest rule (`manifest-id`, `manifest-description`, `obsidianmd/validate-manifest`) | Edit `manifest.json`; the release skill covers the community directory's manifest rules. `manifest-description` also refuses the vague phrases `a lot of things`, `allows to`, `various`, `useful` and `experience.`: say what the plugin does. |

A genuine exception disables one rule on one line with its reason, never a whole file. Do not disable `obsidianmd/*` rules: the directory's runner turns an inline disable of them into an error.

## Traps

- **`lint:fix` and `format` undo each other**: `dprint.json` needs `"useBraces": "always"` and `"importDeclaration.sortNamedImports": "maintain"`. A project from an older template adds both by hand.
- **A warning about another `ESLint` major under `eslint-plugin-obsidianmd`**: some recommended core rules are silently dropped. Add `"overrides": { "eslint": "$eslint" }` to `package.json` and run `npm install`; `npm dedupe` cannot fix it.
- **The demo vault's `demoSetup.ts` and `startup.ts` are linted as source**, so the project's `tsconfig.json` must cover them.
- **CSS**: nothing lints it by default. The opt-in theme-tokens config is `obsidianTokenOnlyStylelintConfig` (`@mnaoumov/obsidian-dev-toolkit/linters/stylelint-config`); see [Lint CSS for Theme Tokens Only](https://mnaoumov.dev/obsidian-dev-toolkit/guides/cli-commands/#lint-css-for-theme-tokens-only). The scanner checks CSS regardless, so `npx check-plugin --scanner` is the way to see its CSS findings.

<!-- Structure and some fix wording adapted from the scanner skill of obsidian-plugin-dev-kit (https://github.com/Dimagious/obsidian-plugin-dev-kit), MIT, Copyright (c) 2026 Dmitriy Yurkin. -->
