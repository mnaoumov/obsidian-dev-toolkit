---
title: Demo Vault
description: Ship a curated vault with your plugin - archived into the GitHub release, and opened by an `Open demo vault` command.
---

`@mnaoumov/obsidian-dev-toolkit` lets a plugin ship a **demo vault** — a curated Obsidian vault, committed to the plugin repo, that showcases the plugin — and lets users open it in one step. There are two cooperating parts:

- **Release side** — at release time, the demo vault is packaged (with the freshly built plugin installed into it) and attached to the `GitHub` release as an archive.
- **Runtime side** — an opt-in `Open demo vault` command downloads that archive and opens it as a vault in a new window.

## Release side: archiving the demo vault

Put a curated vault at `demo-vault/` in your plugin repo root (a normal vault, including its `.obsidian/` config). When you release with [`updateVersion`](/obsidian-dev-toolkit/guides/cli-commands/), the demo vault is archived automatically for Obsidian plugins:

1. The freshly built plugin (from `dist/build/`) is installed into `demo-vault/.obsidian/plugins/<plugin-id>/`.
2. The bundled `demo-vault-helper` bootstrap plugin (shipped inside `@mnaoumov/obsidian-dev-toolkit`) is injected into `demo-vault/.obsidian/plugins/demo-vault-helper/` — see [The `demo-vault-helper` bootstrap plugin](#the-demo-vault-helper-bootstrap-plugin).
3. The whole `demo-vault/` folder is zipped to `dist/build/<plugin-id>-demo-vault.zip`, under a single top-level `<plugin-id>-demo-vault-<version>/` folder — see [Where the version lives](#where-the-version-lives).
4. The archive's `.obsidian/app.json` gets the [demo-vault settings this package owns](#the-appjson-settings-this-package-owns) merged into it.
5. The archived `README.md`'s opening `# heading` gains the version, e.g. `# My Plugin demo vault v1.2.3`. Like the `app.json` settings above, this reaches the archive **entry** only — your committed `demo-vault/README.md` is a tracked file and `updateVersion` archives after it has already pushed, so an in-place write would leave an uncommitted change behind a published release. A vault that ships no `README.md`, or whose README opens on something other than a heading, is left alone.
6. Because the GitHub-release step uploads every file in `dist/build/`, the archive is attached to the release automatically.

If the repo has no `demo-vault/` folder, the step is silently skipped.

### Where the version lives

The archive name carries the plugin id, so several plugins' demo vaults never collide — and deliberately **not** the version. A release asset is already namespaced by its release tag (`…/releases/download/<version>/…`), so the version bought no disambiguation there, while making the asset name change on every single release. That is what breaks the Obsidian Community directory's automated-review overrides: the `Release contains extra unsupported files` finding quotes the asset name in its message, and the message is part of the fingerprint the override matches on, so a settled finding came back on every release.

The version instead rides **inside** the archive, in the two places someone actually meets it:

- The vault sits under one `<plugin-id>-demo-vault-<version>/` folder, so unzipping several releases by hand into one folder neither collides nor leaves you with anonymous directories. It is also the folder name Obsidian's vault switcher shows when the `Open demo vault` command opens it, so both routes agree.
- The `README.md` heading names it, so a vault that has been moved or renamed still says which release it demonstrates.

Nothing else depended on the version being in the name: the opener's local archive cache and its extracted folder are both named from the version it resolved, never parsed out of the asset name.

### Opting out

Archiving is on by default. Pass `--no-demo-vault` to skip it for a release, or set `shouldArchiveDemoVault: false` in the `updateVersion` options.

### The `app.json` settings this package owns

Four Obsidian settings have to be the same in every demo vault, so this package owns them rather than asking each vault to remember them:

| Setting | Value | Why |
| --- | --- | --- |
| `defaultViewMode` | `"preview"` | A note opens as a reader sees it, not as raw markup — the vault is documentation first and an editing surface second. |
| `livePreview` | `false` | Same reason; both are needed, and both are Obsidian-only (`GitHub` never reads `app.json`). |
| `useMarkdownLinks` | `true` | Decides what Obsidian writes when a link is created inside the vault. At the default, every new link is a `[[wikilink]]` — which `GitHub` renders as literal brackets leading nowhere. |
| `newLinkFormat` | `"relative"` | Keeps a link resolving once the vault is extracted to an arbitrary folder. `"absolute"` would not. |

They are injected into the **archived** vault, and a demo vault must **not commit any of them**: a committed copy is a second source of truth that nothing reconciles, and it is the copy that goes stale. The [demo-vault coverage suite](#keeping-the-vault-honest) fails a vault that commits one, and `archivePluginDemoVault` refuses to archive it — so the settings have exactly one owner. Everything else in `app.json` is the vault's own and is carried into the archive untouched.

One consequence worth knowing: because the injection reaches only the archived copy, creating a link while authoring the vault in your own Obsidian still follows *your* settings, not these. The coverage suite's no-wikilink check is what catches that before it ships.

These four settle the **Obsidian** reader and nothing else. `GitHub` never reads `app.json`; it renders every note as HTML whatever the file says. What serves the `GitHub` reader is the markdown itself — Markdown links rather than wikilinks, an `# H1` and prose opener, no `[Docs]` line — so a vault is not GitHub-ready by virtue of these shipping, and no setting under `.obsidian/` can fix a GitHub-rendering problem.

### Consumer setup

- Create `demo-vault/` with the curated notes and an `.obsidian/` config. The config directory must be the default `.obsidian` — the tooling resolves it by name.
- Commit `demo-vault/.obsidian/community-plugins.json` containing **both** ids: `["demo-vault-helper", "<plugin-id>"]`. Listing only the helper is a silent failure: the helper installs, configures and enables **`CodeScript Toolkit` only**, so the vault would bootstrap and run `startup.ts` while the plugin the vault exists to demonstrate stays disabled.
- Do not commit the four [`app.json` settings above](#the-appjson-settings-this-package-owns) — they are injected at release time.
- If `demo-vault/README.md` tells the reader which file to download, name `<plugin-id>-demo-vault.zip` — not a versioned one. Leave its `# heading` unversioned too; the version is [added to the archived copy](#where-the-version-lives) at release time, and a hand-typed one would go stale the moment you release again.
- Commit no plugin `data.json` for any plugin: the helper writes `CodeScript Toolkit`'s config at runtime, before enabling it.
- Gitignore the injected plugins and the workspace state that rewrites itself on every session:

  ```text
  demo-vault/.obsidian/plugins/*
  demo-vault/.obsidian/workspace*.json
  demo-vault/.obsidian/hotkeys.json
  ```

  If your repo-root `.gitignore` drops `node_modules`, re-include anything the vault vendors deliberately — for example `!demo-vault/_assets/**/node_modules/**`.

### The `demo-vault-helper` bootstrap plugin

A demo vault usually showcases the plugin through notes whose code buttons run TypeScript via [CodeScript Toolkit](https://github.com/mnaoumov/obsidian-codescript-toolkit). A code button is a fenced block in the language `codescript-toolkit-button`, or in `code-button`, its old name, which `CodeScript Toolkit` keeps as an alias until its next major version. Every check here accepts both; write the new name once the `CodeScript Toolkit` release that knows it is out. So those buttons work with no manual setup, `archivePluginDemoVault` injects a tiny, plugin-agnostic bootstrap plugin — `demo-vault-helper`, owned, versioned, and bundled by `@mnaoumov/obsidian-dev-toolkit` — into every demo vault at release time. On layout-ready it installs `CodeScript Toolkit` from the community store (if missing), writes its settings, and enables it (writing the settings **before** a fresh enable, so it loads already configured with no reload). Before enabling it, the helper also trusts `_assets/CodeScriptToolkit/startup.ts` and the `_assets/CodeScriptToolkit/Invocables` folder on this device, by adding them to `CodeScript Toolkit`'s per-vault `localStorage` trust lists. So the vault opens with no "Trust the startup script?" prompt, and a button runs on its first click. This grants nothing new: the helper is itself an enabled plugin and could already run any code. If `CodeScript Toolkit` is already enabled but the settings just changed, it is reloaded so it re-reads them; an ordinary re-open (settings unchanged) reloads nothing. `CodeScript Toolkit` then runs the vault's `startup.ts`, and the helper raises the [sandbox notice](#the-sandbox-notice).

Among the settings it writes is a `defaultCodeButtonConfig` that turns `CodeScript Toolkit`'s source viewer on for every button, so a reader can see the code a button runs. Because it is written by the helper, every demo vault gets it without editing a single note.

Because `@mnaoumov/obsidian-dev-toolkit` owns and injects it, a demo vault commits **nothing** helper-related and never needs a manual "install `CodeScript Toolkit`" step; a toolkit bump propagates any fix to every demo vault. To adopt it, a demo vault commits only:

- `demo-vault/.obsidian/community-plugins.json` listing `demo-vault-helper` (alongside your own `<plugin-id>`), so it auto-enables once injected.
- `demo-vault/_assets/CodeScriptToolkit/startup.ts` exporting `invoke(app)` — where the vault opens its start note (e.g. `00 Start`) and does any plugin-specific setup.

No `CodeScript Toolkit` config (`data.json`) is committed — the helper writes it at runtime.

The settings it writes put `CodeScript Toolkit`'s module root at `_assets/CodeScriptToolkit`, its invocable scripts in `Invocables`, and its startup script at `startup.ts`. Four consequences for what the vault commits:

- **`startup.ts` must `export` an `invoke` function**, not run at top level. `CodeScript Toolkit` requires the module and calls `startupScript.invoke(app)`, so a direct-execution script that leans on a top-level global `app` throws `TypeError: this.startupScript.invoke is not a function` the moment the vault loads. An optional `export async function cleanup(app) {}` is called on unload. Use `invoke` to open the start note and do live-safe setup (binding a demo hotkey, say); anything that has to be in place *before* the plugin loads is written by the helper, not here.
- **Put shared button code in `_assets/CodeScriptToolkit/demoSetup.ts`** so each note's code button stays a one-liner — `require('/demoSetup.ts').installAndEnable(app, '<id>')` — instead of a block copy-pasted across notes. Third-party prerequisites install through `installCommunityPlugin` / `enableCommunityPlugin`; never commit someone else's plugin binary.
- **`startup.ts` and `demoSetup.ts` are linted and type-checked like `src/`.** The shared `ESLint` config puts both on the source-file rules, past any `demo-vault/**` ignore of the plugin's own config, with four relaxations: `no-extraneous-dependencies`, since `CodeScript Toolkit` serves `obsidian` and `@mnaoumov/obsidian-lib` to vault scripts; `unicorn/filename-case`, for the `CodeScriptToolkit` folder; `typescript-dev-toolkit/prefer-dedent`, since a copied vault cannot load `dedent`; and `obsidian-dev-toolkit/no-raw-notice`, since the released `CodeScript Toolkit` serves a version of `@mnaoumov/obsidian-lib` without `showAutoHideNotice()`. A `tsconfig.json` has to cover them, or the typed rules refuse the files as outside the project. The shape `create-obsidian-plugin` generates is a `tsconfig.json` beside them that extends the root one (`composite`, `emitDeclarationOnly` into `dist/`, `module: preserve`, `moduleResolution: bundler`, `files` naming the two), referenced from the root `tsconfig.json` so `tsc --build` checks them. Its `types` can name `@obsidian-typings/obsidian-public-latest` while the plugin's own program does not, which the setup code needs for `app.commands`. Including them in the root `tsconfig.json` also works, but only when the plugin's types already cover what they use, and only when no vault `package.json` makes them CommonJS under the root's `node16`.
- **Commit no `Invocables/` placeholder.** The helper creates the folder at runtime, so an empty directory or a `.gitkeep` in `git` is noise that has to be maintained.

### Archiving without a release

`npm run build` only bundles — it does not inject either plugin or write the zip. To prove the whole mechanism locally, call the archiver directly from the plugin root after a build:

```shell
node --input-type=module -e "import { archivePluginDemoVault } from '@mnaoumov/obsidian-dev-toolkit/demo-vault'; console.log(await archivePluginDemoVault());"
```

Both plugins are injected (gitignored) and the zip is written, exactly as at release time.

### `archivePluginDemoVault`

The archiving is exposed directly if you need to call it outside `updateVersion`:

```ts
import { archivePluginDemoVault } from '@mnaoumov/obsidian-dev-toolkit/demo-vault';

// Returns the path of the created zip, or `null` if there is no `demo-vault/` folder.
// The plugin id and version are read from the repo's `manifest.json`.
const zipPath = await archivePluginDemoVault();
```

## Runtime side: the `Open demo vault` command

The runtime side is opt-in. Register `OpenDemoVaultCommandHandler` directly from your plugin (for example in your `CommandHandlerComponent`'s command handlers) — no platform guard is needed, even in a plugin that also runs on mobile. Here `plugin` is your plugin instance and `pluginNoticeComponent` its notice component:

<!-- snippet-check: context declare const plugin: import('obsidian').Plugin; -->
<!-- snippet-check: context declare const pluginNoticeComponent: import('@mnaoumov/obsidian-lib/components/plugin-notice-component').PluginNoticeComponent; -->

```ts
import { OpenDemoVaultCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/open-demo-vault-command-handler';

new OpenDemoVaultCommandHandler({
  app: plugin.app,
  pluginId: plugin.manifest.id,
  pluginNoticeComponent,
  pluginVersion: plugin.manifest.version
});
```

The command is **desktop only** — it hides itself on mobile (its `canExecute` gates on `Platform.isDesktopApp`, so no mobile notice is ever shown), and the desktop-only machinery is loaded on demand (only when the command runs on desktop), so registering the handler is safe on every platform. When invoked the command:

1. Resolves the plugin's `GitHub` repository from Obsidian's community registry (see [`getCommunityPluginRepo`](#getcommunitypluginrepo)).
2. Reads the latest release version. If the installed version is the latest (or newer), its demo vault opens directly; otherwise the user is offered a choice between the latest and the currently-installed version via a [Select Option](https://mnaoumov.dev/obsidian-lib/guides/modals/#select-option) dialog.
3. Downloads the chosen release's `<plugin-id>-demo-vault.zip`. Only the **archive** is cached (under the OS temp directory, keyed by plugin id and version); every open extracts a **fresh** copy into its own folder, so a previous session's edits never leak into a new one. Extracted folders left over from earlier sessions are removed, best-effort, about a day after their last use.
4. Opens the archive's own `<plugin-id>-demo-vault-<version>` folder as a vault in a new window — the same name a hand-unzipped archive produces, and what the vault switcher then shows.

A progress notice is shown from the moment the command is invoked (`Opening demo vault for …`, then `Downloading …`, then `Extracting …`), because resolving the release and downloading the archive can take a while and a silent command invites a second click — which would produce a second extracted vault.

If the plugin is not in the community registry, or no archive exists for the chosen version, a notice is shown and nothing is opened.

### What registering the command costs your bundle

Registering `OpenDemoVaultCommandHandler` puts the opener into your plugin's `main.js`, and with it a `require('node:fs')` and a `window.electron.ipcRenderer.sendSync('vault-open', …)` — extracting the archive writes files outside the vault, and opening a folder as a vault has no non-Electron API. The dynamic `import()` behind the command does **not** change that: an Obsidian plugin ships a single CJS `main.js`, `esbuild` has no code splitting to put a chunk behind, and `import()` defers evaluation rather than excluding the code.

So the Community directory's automated review reports two `Behavior` warnings — *Direct Filesystem Access* and *Electron IPC* — on any listing whose plugin registers this command. Both are accurate: settle them with the review's override, naming the demo-vault opener as the reason. If you would rather not carry them, do not register the handler; the archive is still attached to every release and users can download and open it by hand.

Extraction itself is dependency-free — `extractZipArchive` reads the archive with Node's `zlib`, which `esbuild` already treats as external — so the feature costs a few KB rather than the ~34 KB an `adm-zip` on the runtime path used to add to every plugin built with this library.

### The sandbox notice

Because every open extracts a fresh copy, a user who writes their own notes in a demo vault will not find them in the next one. So once the vault is open, `demo-vault-helper` raises a notice — modelled on Obsidian's own sandbox-vault notice, staying up until it is clicked — that names the plugin the vault demonstrates, gives the folder it was extracted to, says the folder is cleaned up automatically about a day after its last use, and explains that re-running the command creates a new copy.

The notice is raised by the **helper**, inside the demo vault, not by the `Open demo vault` command: that command runs in the vault the user started from, not the one being opened. Nothing is needed to opt in — every demo vault gets it through the injected helper.

### `getCommunityPluginRepo`

Resolves the `owner/name` `GitHub` repository of a community plugin from Obsidian's public `community-plugins.json` registry (the plugin manifest itself carries no repository). The registry is fetched once and cached.

```ts
import { getCommunityPluginRepo } from '@mnaoumov/obsidian-lib/community-plugins';

const repo = await getCommunityPluginRepo('my-plugin'); // e.g. 'owner/my-plugin', or `null` if not listed
```

## Authoring the notes

The demo vault is not a set of samples sitting beside the documentation — it **is** the documentation, read either in Obsidian or straight from `GitHub` by someone who has not installed the plugin. That second reader is what the following rules protect, and the [coverage suite](#keeping-the-vault-honest) enforces them:

1. **Every note opens with an `# H1`, then 1-3 sentences of what it does and why you would want it** — in behavior terms, not technical nouns. A note that goes from its title straight to a button teaches nothing to a reader who does not already know the feature.
2. **Links between notes are `[Text](<./NN Name.md>)`, never `[[wikilinks]]`.** A wikilink renders as literal brackets on `GitHub` and leads nowhere. Angle brackets keep a name with spaces intact. Wikilinks shown *inside* a code fence or inline code are sample text and are fine. A note whose **subject** is the wikilink — an embed spelling the reader is being taught to type, a property value that contrasts with a Markdown link, a fixture that must keep the wikilink a command is meant to leave alone, a link the reader clicks while it still resolves to nothing — says so itself, with the reason, in one of two forms modelled on `ESLint`'s.

   Per line or per region, as an HTML comment (invisible in Obsidian *and* on `GitHub` — the spelling already used for `markdownlint-disable-next-line`):

   ```markdown
   <!-- obsidian-dev-toolkit-disable-next-line demo-vault-validation/no-wikilinks -- Clicking a link to a note that does not exist yet IS the feature. -->
   2. Click this link: [[Projects/Fresh idea]].

   <!-- obsidian-dev-toolkit-disable demo-vault-validation/no-wikilinks -- The wikilink embed is the syntax this note teaches. -->
   ![[basic.html|400]]
   <!-- obsidian-dev-toolkit-enable demo-vault-validation/no-wikilinks -->
   ```

   Per note, in its properties — the only form that reaches a wikilink **inside** a property, where a comment cannot go:

   ```yaml
   ---
   obsidian-dev-toolkit:
     demo-vault-validation:
       allow-wikilinks: The `wikilink` property value is the contrast this note is built around.
   ---
   ```

   Either exempts the note from the wikilink rule only; the rest still apply. A declaration with no reason, one covering no wikilink, a region never enabled again, or a misspelled directive all fail the suite — an exemption nobody can justify, that nothing needs any more, or that silently does nothing is worse than none. Before 4.0.0 both forms were spelled with the retired `obsidian-dev-utils` prefix; that spelling is no longer read, and the suite reports every directive and property still written with it, naming the `obsidian-dev-toolkit` spelling to write instead.
3. **No `[Docs](…)` link line.** The note is the docs; a line pointing elsewhere for the real explanation is the shape this convention exists to remove.
4. **`00 Start.md` is a getting-started narrative**, not a bare list — what the vault is, one concrete first success, then an index grouped under headings with a one-line description per entry. Every other note must be reachable from it.
5. **The first success spells out the mechanics**, because a first-time reader has never seen `CodeScript Toolkit`: a code button renders as a captioned rectangle, **clicking it runs the code**, the result appears below it, and the `</>` toggle beside it reveals the source. Nothing about a coloured rectangle says "button" to someone who does not already know — say it once, in the first example, instead of assuming it.
6. **`.obsidian/app.json` commits none of the [settings this package owns](#the-appjson-settings-this-package-owns)** — the reading experience they configure is injected into the archive, so the vault does not carry a second copy of it.
7. **Every `Try it` section has a code button that performs its setup.** A `Try it` section is a heading of any level starting `Try it`, up to the next heading of the same or a higher level, so a `### Step 2` inside it stays part of it. Flipping the setting the demo needs and creating the note it acts on is what the button is for; a reader asked to do it by hand is a reader the demo lost, and the button's caption or source still shows the manual steps. A section whose steps really cannot be scripted — a drag from outside Obsidian, a gesture on a phone — says so on its heading, with the reason, using the same directive as rule 2:

   ```markdown
   <!-- obsidian-dev-toolkit-disable-next-line demo-vault-validation/try-it-code-button -- Dragging a file in from outside Obsidian cannot be scripted. -->
   ## Try it
   ```

   The `disable` / `enable` region form works too, for several such sections in a row. The checks on the directive are rule 2's: no reason, or covering a section that has a button after all, fails the suite.

Rules 1-3, the reachability half of rule 4, and rules 6-7 are machine-checked by the coverage suite below. Whether `00 Start.md` actually reads as a narrative and rule 5 are convention only — no check can tell prose from filler.

## Keeping the vault honest

`registerDemoVaultCoverageSuite` (from `@mnaoumov/obsidian-dev-toolkit/demo-vault-coverage`) registers a `vitest` suite that reads the plugin's real surface from source and checks the vault against it — without launching Obsidian. Call it once from `src/demo-vault.no-app.integration.test.ts`:

```ts
import { registerDemoVaultCoverageSuite } from '@mnaoumov/obsidian-dev-toolkit/demo-vault-coverage';
import { getRootFolder } from '@mnaoumov/typescript-dev-toolkit/root';

registerDemoVaultCoverageSuite({
  configInterfaces: [{ interfaceName: 'PluginSettings', sourcePath: 'src/plugin-settings.ts' }],
  interfaces: [{ interfaceName: 'CodeButtonContext', kind: 'methods', receiver: 'codeButtonContext', sourcePath: 'src/code-button-context.ts' }],
  nonTrivialGuard: {
    expectDemoNote: '00 Start.md',
    expectMember: 'console',
    interfaceName: 'CodeButtonContext',
    sourcePath: 'src/code-button-context.ts'
  },
  rootFolder: getRootFolder() ?? process.cwd()
});
```

It asserts that every reflected member is demonstrated somewhere in the notes, that no note references a member that no longer exists (rename drift), that `.obsidian/app.json` commits none of the [settings this package injects](#the-appjson-settings-this-package-owns), **and** that the notes follow the authoring rules above.

A note the vault's `.gitignore` drops is not read at all, because a clone does not have it: a scratch note that a button creates on first use would otherwise fail the reachability check on every checkout where the button has run, and pass in CI. A note `git` tracks is read even when an ignore pattern matches it, and outside a `git` work tree every note is read.

The authoring checks are always on — a note that breaks the convention is broken for real readers, so there is no flag to turn them off. The optional `authoring` member only tunes them:

```ts
import { registerDemoVaultCoverageSuite } from '@mnaoumov/obsidian-dev-toolkit/demo-vault-coverage';
import { getRootFolder } from '@mnaoumov/typescript-dev-toolkit/root';

registerDemoVaultCoverageSuite({
  authoring: {
    // Notes outside the learning path, exempt from every authoring check.
    // Defaults to the vault's own README, which addresses someone browsing the repo.
    excludedNotes: ['README.md'],
    // The note every other note must be reachable from. Defaults to `00 Start.md`.
    startNote: '00 Start.md',
    // How a Try it section with no code button (rule 7) is reported: 'warn' prints the
    // sections and passes, 'error' fails. Defaults to 'error'.
    tryItCodeButtons: 'warn'
  },
  rootFolder: getRootFolder() ?? process.cwd()
});
```

The `Try it` check fails the suite like every other authoring check. It is the one you can relax, because it arrived after most vaults were written: set `tryItCodeButtons: 'warn'` while a vault is being brought up to it, so it keeps passing and prints the sections it still has to fix, then drop the setting once the vault is clean. It shipped as a warning in 3.3.0 and became an error by default in 3.4.0.

`docs` stays optional and is only for a plugin that still keeps a separate `docs/` folder: it checks that every feature doc has a demo note linking to it. A plugin whose vault is its documentation has no use for it.

`rootFolder` is the only required member. A plugin with no settings and no public API to reflect — nothing to put in `configInterfaces`, `interfaces` or `nonTrivialGuard` — registers the suite with that alone:

```ts
import { registerDemoVaultCoverageSuite } from '@mnaoumov/obsidian-dev-toolkit/demo-vault-coverage';
import { getRootFolder } from '@mnaoumov/typescript-dev-toolkit/root';

registerDemoVaultCoverageSuite({ rootFolder: getRootFolder() ?? process.cwd() });
```

It then runs every authoring check, plus a guard that the vault is not empty — with no notes to read, the authoring checks would pass by having nothing to look at. Omit the reflection specs, never the suite: the authoring rules apply to every vault, whatever the plugin exposes.

Every check reads the whole vault, and the first read walks it, runs `git check-ignore` and reads every note, so the suite reads it once in a `beforeAll` and gives its tests and that hook a 60 s timeout (`DEFAULT_DEMO_VAULT_COVERAGE_TIMEOUT_IN_MILLISECONDS`) instead of `vitest`'s 5 s default, which a large vault on a busy machine overran. Pass `timeoutInMilliseconds` to change it.

## Clicking every button

The coverage suite reads the notes; it never runs them. A button whose `require('/demoSetup.ts')` path is wrong, or that calls an API which has since changed shape, fails **at click time** — `lint:md` reads the markdown, the coverage suite checks the conventions, and neither executes anything, so nothing in a normal gate run ever finds out. `registerDemoVaultButtonSuite` (from `@mnaoumov/obsidian-dev-toolkit/demo-vault-buttons`) is the gate that does: it opens every note of the in-repo `demo-vault/` in a real Obsidian, clicks each code button, and fails with the note, the caption and `CodeScript Toolkit`'s own captured error for any button that reports an error or never reports at all.

It takes three pieces of wiring, and all three are needed — the suite alone, without the other two, collects nothing or passes vacuously.

### The suite

`src/demo-vault-buttons.demo-vault.integration.test.ts` is the whole per-repo cost:

```ts
import { registerDemoVaultButtonSuite } from '@mnaoumov/obsidian-dev-toolkit/demo-vault-buttons';

registerDemoVaultButtonSuite();
```

It walks the vault including any group folders, so a vault whose walkthroughs are grouped into numbered folders is gated like any other — `Materials/`, `_assets/`, and any folder whose name starts with `.` or `_` are skipped, since they hold fixtures and config rather than walkthroughs. `excludedNotes` matches either a file name or a vault-relative path.

It registers one `it` per note that declares at least one button, and runs one `evalInObsidian` per button — a single closure is one CDP `Runtime.evaluate`, which the harness caps at 30 seconds, so a note with a dozen buttons batched into one closure would time out as a whole instead of naming the button that actually failed.

Every option has a default worth knowing before overriding it:

```ts
import { registerDemoVaultButtonSuite } from '@mnaoumov/obsidian-dev-toolkit/demo-vault-buttons';
import { getRootFolder } from '@mnaoumov/typescript-dev-toolkit/root';

registerDemoVaultButtonSuite({
  // How long a clicked button may take to report a result. Defaults to 10000.
  buttonResultTimeoutInMilliseconds: 10_000,
  // Notes to skip. Defaults to `['README.md']` — the repo-facing page GitHub renders, not a walkthrough.
  // `00 Start.md` is deliberately NOT excluded: landing notes carry buttons of their own.
  excludedNotes: ['README.md'],
  // Folders to skip whole, by name or vault-relative path, such as a group whose notes install a
  // third-party plugin from the community store. Defaults to `[]`.
  excludedFolders: [],
  // Buttons that legitimately do not report success, such as an error demo. Defaults to `[]`.
  expectedNonOkButtons: [],
  // Whether to dismiss a modal a button leaves open while it waits for the result. Defaults to `false`.
  shouldDismissModals: false,
  // The repo root holding `demo-vault/`. Defaults to the resolved repo root, falling back to `process.cwd()`.
  rootFolder: getRootFolder() ?? process.cwd(),
  // How long a note's preview and its buttons may take to mount. Defaults to 12000.
  settleTimeoutInMilliseconds: 12_000
});
```

**The two timeouts are bounded as a SUM, not one at a time.** Clicking a button waits for it to mount and then for its result inside a single `evalInObsidian` closure, so both budgets are spent in one transport call and it is `settleTimeoutInMilliseconds + buttonResultTimeoutInMilliseconds` that has to stay under the 30-second script timeout. Raising one of them for a slow note is an ordinary thing to do and is what puts the pair over. `registerDemoVaultButtonSuite` therefore throws at registration on a sum that reaches the cap, naming both budgets — the alternative is a `WebDriverError: script timeout` raised mid-run against whichever button happened to be slowest, which names the transport and neither budget. An earlier 20000 + 15000 pair failed exactly that way.

### The global setup

The suite opens a temporary copy of the vault, so something has to put the vault there first — including the `CodeScript Toolkit` binary, without which every ```` ```codescript-toolkit-button ```` fence stays an inert code block. That half is `buildDemoVaultPopulate` from `obsidian-integration-testing`; this package deliberately does not duplicate it. Put it in `scripts/demo-vault-global-setup.ts`:

```ts
import type { PopulateFilesParams } from 'obsidian-integration-testing';

import { join } from 'node:path';
import process from 'node:process';
import { CODE_SCRIPT_TOOLKIT_PLUGIN_ID } from '@mnaoumov/obsidian-dev-toolkit/demo-vault-buttons';
import { getRootFolder } from '@mnaoumov/typescript-dev-toolkit/root';
import { buildDemoVaultPopulate } from 'obsidian-integration-testing';
import { createSetup } from 'obsidian-integration-testing/vitest-global-setup-plugin';

const CODE_SCRIPT_TOOLKIT_SETTINGS = {
  invocableScriptsFolder: 'Invocables',
  modulesRoot: '_assets/CodeScriptToolkit',
  shouldHandleProtocolUrls: true,
  startupScriptPath: 'startup.ts'
};

function populate(): PopulateFilesParams {
  return buildDemoVaultPopulate({
    demoVaultPath: join(getRootFolder() ?? process.cwd(), 'demo-vault'),
    injectPlugins: [{
      data: CODE_SCRIPT_TOOLKIT_SETTINGS,
      pluginId: CODE_SCRIPT_TOOLKIT_PLUGIN_ID
    }]
  });
}

const { setup, teardown } = createSetup({
  enableCommunityPlugins: [CODE_SCRIPT_TOOLKIT_PLUGIN_ID],
  populate
});

export {
  setup,
  teardown
};
```

`CODE_SCRIPT_TOOLKIT_PLUGIN_ID` is exported by the same module so no repo has to hard-code `fix-require-modules` — `CodeScript Toolkit` still carries its original manifest id, which no longer matches its name and cannot be changed now that it is published.

The binary is **copied out of your own `demo-vault/`**, where the in-vault `demo-vault-helper` installs it from the community registry the first time the vault is opened. That keeps the run hermetic — no network, nothing to rate-limit — at the price of one manual step per repo. Until it has been done, the setup fails with:

```text
Community plugin "fix-require-modules" is not installed in the demo vault (…/main.js missing).
Open demo-vault/ in Obsidian once so demo-vault-helper installs it, then re-run.
```

Do exactly that, once; the installed copy is gitignored, so each machine that runs the suite does it for itself.

### The vitest project

The suite drives a real desktop Obsidian, like the desktop project, but against a populated copy of `demo-vault/` rather than an empty vault — so it needs its own `globalSetup`, and its own file suffix so the desktop project does not collect it and open it against a vault with no notes:

```ts
import type { TestProjectConfiguration } from 'vitest/config';

import {
  defineObsidianPluginVitestConfig,
  type ObsidianPluginVitestConfigContext
} from '@mnaoumov/obsidian-dev-toolkit/test-runners/vitest-config';

export const config = defineObsidianPluginVitestConfig({
  customProjects(context: ObsidianPluginVitestConfigContext): TestProjectConfiguration[] {
    return [
      {
        test: {
          ...context.desktop,
          globalSetup: ['./scripts/demo-vault-global-setup.ts'],
          include: ['src/**/*.demo-vault.integration.test.ts'],
          name: 'integration-tests:demo-vault'
        }
      }
    ];
  }
});
```

Then add the project to `scripts/test-integration.ts` alongside the standard ones. Both halves matter: a project that is never declared matches no filter, and `vitest` fails the run with `No projects matched the filter "integration-tests:demo-vault"` — which, in a script that awaits its projects in order, also stops every project after it from running at all. A suite file whose suffix matches no declared project's `include` is collected by nothing and reports nothing, which looks exactly like passing.

Run it in isolation with `npx vitest run --project integration-tests:demo-vault`.

### What reading view does to the assertions

Two quirks of Obsidian's reading view shape the suite, and both explain assertions that otherwise look too weak:

- **It renders on demand and unmounts sections far off-screen**, so no single scroll position holds a whole note's buttons: sitting at the top never mounts the last ones, and sitting at the bottom never mounts the first ones. The suite therefore **walks** the preview — a viewport at a time, wrapping back to the top — while it waits, and accumulates the captions it sees along the way. Pinning the preview to the bottom instead would report every button that was not near the end of its note as never rendered (`status: 'notRendered'`), so if you see that status, the button may not have failed at all: the suite may have failed to reach it. Its failure line carries what WAS mounted when the suite gave up (the active file, the view and its mode, the captions mounted, and the scroll position), so it can be told apart from a button that really never rendered from the log alone. A button that rendered, was clicked and never reported a result is `status: 'timeout'` instead, with whatever it printed.
- **A button that opens a note moves the active view out from under the suite.** Every lookup reads the active `MarkdownView`, so the first button that navigated (an ordinary thing for a demo button to do) would send every later button in that note to `status: 'notRendered'`, which reads as a button that never rendered rather than one looked for in the wrong view. So the note is re-opened before each click, so buttons are independent of what the ones before them did to the workspace. One consequence worth designing for: a button that acts on "the current file" sees the walkthrough note, not whatever a previous button opened.
- **While it settles it can hold several elements per fence** — the same button has been observed rendered twice, so a four-button note reports six buttons with the first two captions duplicated. Buttons are therefore addressed **by caption, deduplicated**, never by index: indexing would click one button twice and miss another entirely. For the same reason the count assertion is a lower bound (at least as many distinct buttons rendered as the source declares), which still catches the failure that matters — a fence that silently stayed a plain code block.

## The vault as the documentation site

The demo vault can also be the plugin's documentation site, built with the same `Astro` and `Starlight` setup the toolkit's library sites use, so the site is never written separately. `buildPluginDocsSite` turns the vault into `Starlight` pages, then draws the Open Graph cards, runs `astro build`, checks every link of the output and checks that the sidebar lists every page:

- **`00 Start.md` becomes the site's index**, every other note at the vault root a page of the sidebar's guides group, ordered by its leading number, and the vault's `README.md` the "demo vault" page every try-me page links to. A note in a folder becomes a page under `vault/`, listed in the sidebar: each folder is a collapsed group after the guides, labelled with its name without a leading number and nested as the folders are, its folder's page first as `Overview`, then its notes and the folders inside it by name. A folder note (`Topics/!.md`, a name with no letter or digit) becomes its folder's page, `vault/topics/`, and a note named `Index.md` is served at its folder's route, as `Starlight` serves every `index.md`; two notes that would share a route stop the build, naming both. A note under `_assets` is never a page.
- **Every built page has a sidebar entry, or the build fails.** A page the site must keep but not list, such as a link target of a demo, goes in `sidebarExcludedPages` in the site's configuration with the reason, by its route: `{ 'vault/fixtures/target/': 'only a link target of the rename demo' }`. An entry naming no page, or a page the sidebar lists, fails the build too, so the list never goes stale.
- **Links follow the notes.** A Markdown link to a note (`[Central topic](<./Topics/Central topic.md>)`, the angle-bracket form included), a wikilink and a link to a heading point at the note's page, and a link or embed whose target is missing renders as its text. A linked or embedded file other than a note, one under `_assets` included, is copied into the site and linked, and an embedded image or video is shown.
- **Obsidian syntax becomes `Starlight` syntax.** A callout becomes an aside, with its title, `%%comments%%` and block ids are dropped, `==highlights==` become marks, and a note's properties are shown as a YAML block.
- **A plugin's own code block languages can be highlighted as the language inside them.** The site's highlighter does not know a block language such as `dataview` or `ad-note`, so it shows the block as plain text and the build warns once per block. Map each to the language its content is written in with `codeBlockLanguages` in the site's configuration, for example `{ 'advanced-metadata-cache': 'yaml', 'ad-*': 'md' }`: a key ending in `*` matches every language starting with the rest of it, an exact key wins over a pattern, and the rest of the fence's info string, such as a `title`, is kept.
- **Link text that is a note's file name loses its leading number**, as the sidebar and the page titles do: `[01 Feature](<./01 Feature.md>)` and `[[01 Feature]]` both read "Feature" on the site. The vault keeps the number, which orders its notes.
- **A note with a code button block or a `Try it` section is a try-me note.** The site cannot run a button, so it shows a "Try this in Obsidian" aside linking the demo-vault page instead. **Every `Try it` section is left out of the site** (a heading of any level starting `Try it`, up to the next heading of the same or a higher level, as in [Authoring the notes](#authoring-the-notes)), and the aside takes the place of the first one; a try-me note with no `Try it` section shows the aside at the top. **A button whose code calls `require('/demoSetup.ts')` is left out wherever it is**, since it only sets the vault up; any other button is shown as code titled with its caption, which is what a note teaching the buttons themselves wants.
- **The rest of the vault-only text is marked in the note, with Obsidian comments, so the vault hides the markers.** Everything between a line `%% docs-site: vault-only %%` and a line `%% docs-site: end %%` stays in the vault and is left out of the site. A comment block opened by a line `%% docs-site: site-only` and closed by a line `%%` is the reverse: hidden in the vault and shown on the site. Together they keep one note the source of both, which is how the start note gets its site wording:

  ```md
  %% docs-site: vault-only %%
  Welcome to the Sample demo vault. Open [01 Feature](<./01 Feature.md>) and press its first button.
  %% docs-site: end %%

  %% docs-site: site-only
  `Sample` does one thing well. Read [01 Feature](<./01 Feature.md>) to see what.
  %%
  ```

- **Each page's `Edit page` link opens the note it was generated from** (`<repo>/edit/main/demo-vault/<note path>`, with the folder `vaultDirectory` names), not the generated page file, which the plugin's `.gitignore` excludes, so the site-wide link to it would answer 404.
- **The build fails when a page would still publish vault-only text**: a code button block, a `require()` of `demoSetup.ts` (in prose or in code), or a welcome to the demo vault outside code. The error names each note, the page and line, and the markers that leave the text out. A vault-only marker with no end marker fails too.
- **A property decides whether a note is a try-me note outright**, and can also leave a note out of the site, for a note the site cannot carry, such as one that links to a misspelled website on purpose:

```yaml
obsidian-dev-toolkit:
  docs-site:
    try-me: false
    publish: false
```

The site takes the same `astro.config.ts`, `docs/src/content.config.ts` and `docs/public/favicon.svg` a library site does, and `astro` and `@astrojs/starlight` in `devDependencies`: `Astro` processes only the integrations a project declares, so without them the build fails on an `astro:` import. The build owns `docs/src/content/docs/index.md`, `guides/`, `vault/` and `docs/public/vault-files/`, and rewrites them on every run.

<!-- snippet-check: skip the site configuration module is the plugin's own -->
```ts
// scripts/docs-build.ts
import { buildPluginDocsSite } from '@mnaoumov/obsidian-dev-toolkit/docs-site/plugin-docs-site';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';

import { DOCS_SITE_CONFIG } from './docs-site-config.ts';

await wrapCliTask(() => buildPluginDocsSite(DOCS_SITE_CONFIG));
```

`devPluginDocsSite` serves it with `astro dev`. Pages are generated before the server starts, so run it again after editing a note.

## The vault and the rest of your tooling

The shared script runners are demo-vault-aware, so nothing here needs the shared scripts patched.

- **`markdownlint`** lints the vault like the rest of your documentation — do **not** add a scoped `demo-vault/.markdownlint-cli2.jsonc`. Such a file used to be needed to switch off `MD041` (notes that opened with a `[Docs]` link instead of a heading) and `MD052` (notes navigated by wikilinks); the coverage suite now forbids both outright, so the suppressions suppress nothing. Keep the file only where a note legitimately carries a wikilink outside a fence, only for `MD052`, and write the reason in it. The vault's own `README.md` is exempt from the coverage suite but not from `markdownlint`, so it still needs an `# H1`.
- **`cspell`** — add demo-specific words (plugin ids and the like) to the repo's `cspell.json` `words`.
- **`eslint`, `tsc` and `dprint`** should leave `demo-vault/_assets` alone: the demo scripts show unusual module and `require` styles on purpose, and a formatter that "fixes" them breaks the lesson. Exclude the vault in `eslint` (`ignores: ['demo-vault/**']`), keep it out of the `tsconfig` `include`, and add `demo-vault` to `excludes` in the project's `dprint.json`. The shared `eslint` config does not do this for you.
- **Link checking does cover the notes.** A broken link in a demo note is a real broken link — fix it rather than excluding the vault.
