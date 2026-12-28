---
title: Getting started
description: Set up an Obsidian plugin on `@mnaoumov/obsidian-lib` and `@mnaoumov/obsidian-dev-toolkit`, wire up the build tooling, and make your first call.
sidebar:
    order: 0
---

An Obsidian plugin built on these packages takes two of them: `@mnaoumov/obsidian-lib`, the runtime library the plugin calls while it runs in Obsidian, and `@mnaoumov/obsidian-dev-toolkit`, the tooling it builds, lints, tests and releases with. This guide gets you from an empty project to your first call and your first build.

## Installation

The runtime library is a dependency, because its code is bundled into the plugin's `main.js`. The toolkit is a devDependency, because nothing of it ships:

```bash
npm install @mnaoumov/obsidian-lib
npm install --save-dev @mnaoumov/obsidian-dev-toolkit
```

If you are starting a brand-new plugin, [`create-obsidian-plugin`](https://github.com/mnaoumov/create-obsidian-plugin) scaffolds a project that already wires up both packages and every script below.

## Your first helper call

Everything the runtime library exposes is a normal import from one of its subpaths. For example, show a prompt modal without writing any modal boilerplate:

```typescript
import { prompt } from '@mnaoumov/obsidian-lib/modals/prompt';

const name = await prompt({
  app,
  title: 'Enter your name'
});
```

The [Obsidian Lib](https://mnaoumov.dev/obsidian-lib/) site documents the runtime library: its [plugin helpers](https://mnaoumov.dev/obsidian-lib/guides/plugin-helpers/), [modals](https://mnaoumov.dev/obsidian-lib/guides/modals/), [setting components](https://mnaoumov.dev/obsidian-lib/guides/setting-components/), and the [import styles](https://mnaoumov.dev/obsidian-lib/guides/helper-functions/) it offers.

## Your first build script

The toolkit's commands are functions you wrap in your own `scripts/`, one entry point per `npm` script. Plain `node` runs them, erasing their types, so developing the plugin needs Node 24.12 or newer, which a `devEngines.runtime` entry in `package.json` can require. A script, and every source file it imports, can use no `enum`, parameter property or value `namespace`:

```typescript
// scripts/build.ts
import { build } from '@mnaoumov/obsidian-dev-toolkit/bundlers/esbuild';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';

await wrapCliTask(() => build());
```

Then wire it into `package.json`:

```json
{
  "scripts": {
    "build": "node scripts/build.ts"
  }
}
```

`npm run build` now bundles the plugin into `dist/build`. `wrapCliTask` comes from `@mnaoumov/typescript-dev-toolkit`, a required peer dependency of the toolkit that `npm` installs with it.

## Copying the bundled templates

You do not have to write the script and config files by hand. Ready-made templates ship inside the installed package, under `node_modules/@mnaoumov/obsidian-dev-toolkit/dist/templates`:

- `dist/templates/scripts/` holds the script entry points, grouped by the module they use (`build/`, `bundlers/`, `formatters/`, `gate/`, `linters/`, `test-runners/`, `version/`), and the shared config logic files at its top level (`commitlint-config.ts`, `eslint-config.ts`, `markdownlint-cli2-config.ts`, `nano-staged-config.ts`, `vitest-config.ts`). Copy the ones you need into your project's `scripts/` folder, naming each one after the `package.json` script that runs it.
- `dist/templates/` itself holds the thin root config files a project keeps at its root: `commitlint.config.ts`, `eslint.config.mts`, `vitest.config.ts`, `dprint.json`, `.markdownlint-cli2.mjs` and `.nano-staged.mjs`. Each one re-exports its matching `scripts/*-config.ts`, so copy both halves together.

The `commitlint-config`, `markdownlint-cli2-config`, `nano-staged-config` and `vitest-config` templates work as they are. `eslint-config` is a baseline you adapt to your plugin.

## Tool names in Markdown

The shared `obsidianMarkdownlintCli2Config` enables `tool-name-as-code`: commands, tools, libraries, frameworks, shells and services named in prose must be code spans. For example, write “build with `esbuild`” and “publish through `GitHub Actions`”. `npm run lint:md:fix` wraps bare names automatically.

The exported `TOOL_NAMES` list in `@mnaoumov/obsidian-dev-toolkit/linters/tool-names` is the single source of spellings. Matching is case-sensitive: `Solid` is a framework, while “a solid default” stays prose. The longest name wins, so `GitHub Actions` becomes one code span. Code, headings, block quotes, quoted text, links and images, HTML, front matter, URLs, handles, paths and longer package names are left alone. Multi-word names split across lines are not matched. A name followed by a colon and a word with no space between them is marked together with the rest, so `node:fs/promises` and `npm:package` are one code span each, and so is a script run such as `npm run lint:md`; before an ordinary colon and a space only the name is marked.

Extend or narrow the rule in your `scripts/markdownlint-cli2-config.ts`:

```typescript
import { obsidianMarkdownlintCli2Config } from '@mnaoumov/obsidian-dev-toolkit/linters/markdownlint-cli2-config';

export const config = {
  ...obsidianMarkdownlintCli2Config,
  config: {
    ...obsidianMarkdownlintCli2Config.config,
    'tool-name-as-code': {
      additionalToolNames: ['Custom Tool'],
      excludedToolNames: ['husky']
    }
  }
};
```

An exclusion wins over both the shared list and additions. For a one-off quotation or ambiguous name, use a standard `markdownlint` suppression with its reason.

## Command names in Markdown

The shared config also enables `command-name-as-code`: a command name is one code span over the whole name, exactly as the command palette shows it, such as `` `Advanced Note Composer: Merge file` `` or `` `Toggle bold` ``. It reports, and `npm run lint:md:fix` rewrites to that one span:

- bold, italic or quotation marks around the name: `` **`Plugin`: Command** ``, `"Plugin: Command"`, `**Toggle bold**`;
- a code span over one half only: `` `Plugin`: Command `` or `` Plugin: `Command` ``;
- the plain `Plugin: Command`, and a core command such as `Toggle bold` written plainly in the middle of a sentence.

The rule knows Obsidian's own command names, core plugins' included, and your plugin's own: `<manifest name>: <name>` for every `name` or `commandName` string property in a source file under `src/` whose path holds `command`. A core command with no plugin prefix, such as `Toggle bold`, is read as a command only on a line that says `command`, `palette` or `hotkey`, or a verb that runs one (`run`, `press`, `execute`, `invoke`, `trigger`), since elsewhere a name such as `New tab` is usually the menu item. Where it cannot tell where a plugin's command ends, it reports without a fix. A plugin name it reads from the same list as `plugin-name-as-code`, which in turn leaves a plugin name followed by `: Command` to this rule, so the two fixes together give one span.

Name more commands, or take a name out, in your `scripts/markdownlint-cli2-config.ts`:

```typescript
import { obsidianMarkdownlintCli2Config } from '@mnaoumov/obsidian-dev-toolkit/linters/markdownlint-cli2-config';

export const config = {
  ...obsidianMarkdownlintCli2Config,
  config: {
    ...obsidianMarkdownlintCli2Config.config,
    'command-name-as-code': {
      additionalCommandNames: ['My Plugin: Built at run time'],
      excludedCommandNames: ['New tab']
    }
  }
};
```

It also takes `plugin-name-as-code`'s `additionalPluginNames` and `excludedPluginNames`.

## Hotkeys in Markdown

The shared config also enables `hotkey-as-code`: a hotkey is one code span over the whole chord, `Ctrl + Shift + I`, never one span per key joined by a plain `+`. It reports, and `npm run lint:md:fix` rewrites to that one span, two or more code spans joined by `+` whose first key is a modifier (`Ctrl`, `Cmd`, `Shift`, `Alt`, `Option`, `Mod`, `Meta`, `Win` and their long forms) and whose other keys are key names (a modifier, one character, a function key, a capitalized name such as `Enter`, or a short upper-case name such as `ESC`). A `/` between spans is one key's alternative, so `` `Ctrl`/`Cmd` + `P` `` becomes `Ctrl/Cmd + P`. The text between the spans is kept as written.

It leaves alone a key joined to a mouse action, `` `Alt` + click ``, and code names joined by `+` in prose, `` `loadPlugin` + `manifests` ``, whose first span is no modifier.

## Properties in user-facing text

Since Obsidian 1.4, the word Obsidian shows users for the key-value data at the top of a note is **properties**: the Properties view, the `Properties` core plugin and the help page all use it. `frontmatter` is the name of the storage format and the word the API uses (`frontmatter`, `processFrontMatter`, `FrontMatterCache`). So text a user reads says properties, and keeps `frontmatter` for the raw YAML block itself, for code and for the API.

The shared Markdown config enables `no-user-facing-frontmatter`, which reports `frontmatter`, `front matter` and `front-matter` in the prose of a Markdown file: paragraphs, lists, tables, headings and link text. It leaves alone code spans and code blocks, block quotes (the quoted words are somebody else's), link destinations, wikilinks and URLs, and the YAML block at the top of the file. It skips `AGENTS.md`, `CLAUDE.md` and `CHANGELOG.md`, and the files under `docs/agents/` and `.agents/docs/` that a long `AGENTS.md` is split into, whose readers are developers or whose entries are already published. The shared `ESLint` config enables the rule of the same name, which reads the strings a user sees: `new Notice(...)`, `setName`, `setDesc`, `setText`, `appendText`, `setTitle`, `setPlaceholder` and `setTooltip`, the `text` of `createEl`, `createDiv` and `createSpan`, a command's `name` in `addCommand`, the `desc` of a settings definition (any object literal's `desc` property, as `settingEx` takes), and every value in a translation file under `i18n/locales/`.

Both rules allow:

1. the names of the plugins whose subject is the raw YAML, `Frontmatter Markdown Links` and `Preserve Frontmatter Formatting`;
2. the gloss "properties (the YAML `frontmatter` at the top of the note)", once in a Markdown file and in any UI string, which ties the two words together at the first mention;
3. in the `ESLint` rule, a setting description that also says properties, so that Obsidian's settings search finds the setting under either word: `setDesc('How the properties (frontmatter) of merged notes are combined.')`, or the same text as a settings definition's `desc`. A description built with `createFragment((f) => { ... })`, passed to `setDesc` or as `desc`, counts as one text, so properties in one `appendText` covers `frontmatter` in another;
4. the phrases your project lists in `allowedPhrases`, matched without regard to case, for text that really is about the raw YAML.

Neither rule fixes anything, since the sentence has to be rewritten around the new word. A setting label says properties alone (`Properties merge strategy`); keep its stored setting key as it is. In `scripts/markdownlint-cli2-config.ts`, extend the allowed phrases, or skip a file with `excludedFiles` (a file name or a path from the repository root):

```ts
import type { MarkdownlintCli2ConfigurationSchema as MarkdownlintCli2ConfigSchema } from '@mnaoumov/typescript-dev-toolkit/linters/markdownlint-types/@types/markdownlint-cli2-config-schema';

import { obsidianMarkdownlintCli2Config } from '@mnaoumov/obsidian-dev-toolkit/linters/markdownlint-cli2-config';

export const config: MarkdownlintCli2ConfigSchema = {
  ...obsidianMarkdownlintCli2Config,
  config: {
    ...obsidianMarkdownlintCli2Config.config,
    'no-user-facing-frontmatter': {
      allowedPhrases: ['frontmatter delimiters'],
      excludedFiles: ['docs/yaml-format.md']
    }
  }
};
```

The `ESLint` rule takes the same `allowedPhrases` option as `'obsidian-dev-toolkit/no-user-facing-frontmatter': ['error', { allowedPhrases: [...] }]`.

## Plugin README shape

The shared config also enables `plugin-readme-shape`, which checks the repository-root `README.md` of a plugin (a project with a `manifest.json` and a `src/main.ts`). Every other Markdown file, and the README of a project that is not a plugin, is left alone. Nothing it reports is fixable, since each finding needs prose.

The README is held to the four-audience skeleton, and one with no `## Quick start` section is reported as not in that shape at all:

1. Above the first `##` section: a one-line description under the badge line, then a hero film or screenshot, then a list of 3 to 5 key features.
2. The sections `## Quick start`, `## Feature tour`, `## Documentation`, `## See also`, the optional `## Rebranding` and `## Attributions`, `## Support` and `## License`, in that order, and no others.
3. `## Quick start`: 2 or 3 numbered steps, a link to the docs site `https://mnaoumov.dev/<repo name>/` and the `<plugin id>-demo-vault.zip` download.
4. `## Feature tour`: 1 to 5 `###` features, each in at most three sentences with at most one picture and a `More:` line linking its docs page.
5. `## Documentation`: a list of absolute `https` links, one of them to the docs site, and a Debugging entry naming the plugin id and linking `https://mnaoumov.dev/obsidian-lib/guides/debugging/`.

A renamed plugin keeps its id, so its users meet the old name in the plugin folder and the directory URL. A plugin whose `manifest.json` name, in kebab case, is not its id (a leading `obsidian-` in the id aside) must say so in two places:

1. Directly under the description, this line: ``> formerly known as `<old name>`, see [Rebranding](#rebranding) section for more details``.
2. A `## Rebranding` section holding the sentence ``This plugin was formerly known as `<old name>`.`` and naming the ``previous id `<plugin id>` ``.

Whatever its shape, every line naming `images/films/<name>.gif` must be the demo-film line, with an alt text that says what happens in the film and a width of `600` (desktop) or `580` (phone):

```html
<a href="https://github.com/<owner>/<repo>/blob/HEAD/images/films/<name>.mp4"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/<owner>/<repo>/HEAD/images/films/<name>.png"><img src="images/films/<name>.gif" alt="<what happens>" width="600"></picture></a>
```

and `images/films/` must hold the film's `.gif`, `.mp4` and `.png`, the GIF at most 2048 KB, which is what [`encode-demo-films`](/obsidian-dev-toolkit/guides/demo-films/) writes.

The plugin id comes from `manifest.json`, and the `<owner>/<repo>` slug from `package.json` `repository`, else the `origin` remote. A plugin with neither passes the rule's `repo` option. A plugin whose README needs no Debugging entry, such as a debugging plugin, turns that one check off:

```ts
// scripts/markdownlint-cli2-config.ts
import { obsidianMarkdownlintCli2Config } from '@mnaoumov/obsidian-dev-toolkit/linters/markdownlint-cli2-config';

export const config = {
  ...obsidianMarkdownlintCli2Config,
  config: {
    ...obsidianMarkdownlintCli2Config.config,
    'plugin-readme-shape': { requiresDebuggingEntry: false }
  }
};
```

A plugin with no docs site at `https://mnaoumov.dev/<repo name>/`, such as a template whose documentation is its demo vault on `GitHub`, sets `hasDocsSite: false`: the Documentation list then need not link the site, and the Quick start offers the demo vault online through any absolute `https` link into the repository's `demo-vault/` folder, such as its start note on `GitHub`, never a `.zip` download. Every Documentation entry must still be an absolute `https` link.

A deprecated plugin whose README only points to its successor sets `requiresSkeleton: false` instead, which leaves the skeleton unchecked and still checks its demo films.

## One plugin description

A plugin has one description, `manifest.json` `description`, which the community directory and Obsidian's plugin browser show. Three checks of the shared configs keep every other copy from drifting away from it:

1. The `markdownlint` rule `plugin-readme-description` reads the README's one-line description, the first prose line under the H1 and its badge line, and reports it when it does not say what the manifest says. The two are compared as plain text: code spans and emphasis are unwrapped, `[text](url)` reads as `text` and whitespace is collapsed, so the README may mark plugin and tool names as code and link them. A README with no such line is reported at its first line. It checks only a plugin's repository-root `README.md`, and nothing it reports is fixable.
2. The `ESLint` rule `obsidian-dev-toolkit/plugin-package-json-description` reports a `description` in a plugin's `package.json`: a plugin is never published to `npm`, so no page shows that copy and it can only go stale. Remove it. A published package (no `manifest.json` and `src/main.ts` beside its `package.json`) keeps its `description`, which is its `npm` description, and its README lead is free prose.
3. `obsidian-dev-toolkit/manifest-description` reports a vague phrase in the manifest's `description`: `a lot of things`, `allows to`, `various`, `useful` and `experience.`, matched case-insensitively. Write a concrete sentence that says what the plugin does.

The `GitHub` repository description is the fourth copy, and no push touches it, so the release sets it: `npm run release` once the release is published, and `release:ci` once the release run is green, both from the released `manifest.json` (see [Version Management](/obsidian-dev-toolkit/guides/cli-commands/#version-management) and [Release on CI](/obsidian-dev-toolkit/guides/ci-and-release/#release-on-ci)).

## Mobile screenshots without the live status bar

The shared config also enables `mobile-screenshot-status-bar`. Through a plugin's repository-root `README.md`, it checks every committed `images/screenshots/screenshot-mobile-*.png`, whether or not the README shows it, and reports a frame whose top 48 px still hold the live Android status bar: the clock at the left, the radio and battery icons at the right. Such a frame changes on every re-capture, so it can never be reproduced. Run the device frame through `paintOutStatusBar` from `obsidian-integration-testing` before captioning it, and capture it again. A finding lands on the line naming the frame, or on line 1 when the README does not name it. Nothing it reports is fixable.

A page capture has no status bar, so it passes: the rule looks for content at both edges of the band with nothing in the middle, where a page capture is either flat or carries content across the middle too. A pixel counts as content only when it differs from the top pixel of its own column, so a panel edge running down the whole band is not content. A plugin whose frames have another band height, or whose frame genuinely has that shape, sets the rule's options:

```ts
// scripts/markdownlint-cli2-config.ts
import { obsidianMarkdownlintCli2Config } from '@mnaoumov/obsidian-dev-toolkit/linters/markdownlint-cli2-config';

export const config = {
  ...obsidianMarkdownlintCli2Config,
  config: {
    ...obsidianMarkdownlintCli2Config.config,
    'mobile-screenshot-status-bar': { bandHeightInPixels: 48, excludedFiles: ['screenshot-mobile-9.png'] }
  }
};
```

## Where to go next

- [Commands](/obsidian-dev-toolkit/guides/cli-commands/): the plugin builder, the development build with hot reload, and the plugin release.
- [Demo Vault](/obsidian-dev-toolkit/guides/demo-vault/): ship a curated vault with every release.
- [Testing](/obsidian-dev-toolkit/guides/testing/): the plugin's `Vitest` projects, its test setup, and the integration-test harness.
- [API reference](/obsidian-dev-toolkit/api/): the complete API, generated from the package's TSDoc.
- [TypeScript Dev Toolkit](https://mnaoumov.dev/typescript-dev-toolkit/): the generic commands the toolkit builds on (format, lint, spellcheck, the branch gate).
