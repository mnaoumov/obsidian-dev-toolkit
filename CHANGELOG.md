# CHANGELOG

## 19.7.0

This release has 4 new features and 1 fix. 4 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **deps:** accept @mnaoumov/obsidian-lib 16 as a peer
- **vitest-config:** clear leftover notices and fix the serial file order
- **deps:** accept `typescript-dev-toolkit` 19
- **lint:** report a dialog close button selector that Obsidian 1.13 made stale

### Fixed

- **smoke-pack:** list the notice clearing setup as peer-bound

## 19.6.1

This release has 1 fix. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Fixed

- **lint:** turn `no-raw-notice` off for demo vault setup code

## 19.6.0

This release has 1 new feature. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- accept the new `CodeScript Toolkit` button name and lint code block names

## 19.5.0

This release has 1 new feature, 1 fix and 1 documentation change. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **lint:** skip agent topic files in no-user-facing-frontmatter, and split AGENTS.md into them

### Fixed

- **release:** write the release notes with the function a local release uses

### Documentation

- say how a command without --help joins the pack smoke

## 19.4.1

This release has 1 fix.

### Fixed

- **ci:** bound the emulator boot of a release, and free the disk space a private runner lacks

## 19.4.0

This release has 8 new features and 1 fix. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **lint:** ask a plugin's `.env.example` for `OBSIDIAN_CONFIG_FOLDER`
- **deps:** accept `typescript-dev-toolkit` 17 and 18
- **ci:** add a probe to the release workflow that is green when its tests fail
- **lint:** report a notice built with `new Notice()`
- **lint:** report a notice button built by hand
- **eslint-config:** require a CI release to run the integration suites
- **eslint-config:** require the documentation site to build in CI
- **vitest-config:** seed the `data.json` of the plugin under test with `withPluginData`

### Fixed

- **ci:** give the release emulator a phone-sized screen

## 19.3.0

This release has 2 new features. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **eslint-config:** ask for the switches that hide the community commands
- **eslint-config:** require a plugin to take its community commands from `PluginBase`

## 19.2.0

This release has 1 new feature and 2 fixes. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **eslint-config:** report a per-note setting read outside the plugin's own property

### Fixed

- **bundlers:** keep parcel's root in the plugin's folder whatever lockfile it uses
- **linters:** mark a `node:` or `npm:` specifier as one code span

## 19.1.0

This release has 2 new features.

### New

- **version:** refuse a plugin release bundling `@mnaoumov/obsidian-lib` below 15.0.0
- **deps:** accept @mnaoumov/obsidian-lib 15 as a peer

## 19.0.0

This release has 1 breaking change.

### Breaking changes

- drop `jiti` and run the scripts and shared config loaders with Node

## 18.0.0

This release has 1 breaking change and 1 fix.

### Breaking changes

- **bundlers:** fail a production build whose release files pass the 5 MB Sync limit

### Fixed

- **workflows:** give the release script of the `prepare` job a `GH_TOKEN`

## 17.0.0

This release has 2 breaking changes, 5 new features, 1 fix and 1 documentation change. 3 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Breaking changes

- **eslint-config:** skip serialized Obsidian callbacks in prefer-noop-async
- **version:** set the `GitHub` description through `typescript-dev-toolkit`'s helper

### New

- **plugin-readme-shape:** require the rebranding notice in a renamed README
- **eslint-config:** report dispatch inputs passed to reusable workflows under other triggers
- add `no-read-only-copyable-text-input` lint rule
- **docs-site:** list every vault folder page in the plugin site sidebar
- **version:** run the desktop performance suites before a local release

### Fixed

- **bundlers:** minify with `terser` while `webpack`'s own minifier miscompiles

### Documentation

- **changelog:** credit the authors of merged pull requests

## 16.5.0

This release has 1 new feature and 1 documentation change.

### New

- **version:** refuse a feat release of a deprecated plugin

### Documentation

- note that the release preflight refuses an outdated `typescript-dev-toolkit`

## 16.4.0

This release has 3 new features and 1 fix. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **deps:** accept @mnaoumov/obsidian-lib 14 as a peer
- report a path-list setting matched by hand instead of PathSettings
- report a feature registered by a deprecated plugin

### Fixed

- **ci:** pass a tag-mode release already published with this build's assets

## 16.3.0

This release has 5 new features, 2 fixes and 1 improvement. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **linters:** read a settings definition desc, and a desc fragment as one description
- **linters:** add `Advanced Export` to the plugin names, beside its former name
- **version:** refuse a plugin release bundling `@mnaoumov/obsidian-lib` below 13.2.0
- **linters:** hold a plugin's descriptions to manifest.json, and set `GitHub`'s on release
- **linters:** fail a workflow that deploys Pages in its upload job

### Fixed

- **docs-site:** resolve a demo-vault link whose text holds code spans
- **templates:** lint the templates with the shared config

### Improved

- **bundlers:** keep identifier names in `vite`, `webpack` and parcel production builds

## 16.2.0

This release has 1 new feature. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **workflows:** start the Pages workflow after a CI release

## 16.1.0

This release has 1 new feature and 1 fix.

### New

- **linters:** plugin-readme-shape hasDocsSite option for a plugin with no docs site

### Fixed

- **docs-site:** point each plugin docs page edit link at its demo-vault note

## 16.0.0

This release has 1 new feature.

### New

- **docs-site:** leave vault-only text out of the plugin docs site

## 15.5.0

This release has 2 new features and 1 fix. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **linters:** know `Link Editor`, the new name of `Edit Link Alias`
- **plugin-readme-shape:** report a plugin README with no Quick start

### Fixed

- **deps:** admit @mnaoumov/typescript-dev-toolkit 15 in the peer range

## 15.4.0

This release has 1 new feature.

### New

- **test-runners:** download Obsidian for the desktop projects on a Linux CI runner

## 15.3.0

This release has 3 new features and 1 documentation change. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **test-runners:** publish `obsidian-lib` on window.__obsidianDevToolkit.obsidianLibModule
- **deps:** admit `obsidian-integration-testing` 19 as the optional peer
- **linters:** know `Advanced Link Format`, the new name of `Better Markdown Links`

### Documentation

- **workflows:** pin the caller examples to the current release

## 15.2.0

This release has 3 new features. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **linters:** add the `no-user-facing-frontmatter` rules
- **linters:** add core command replacement rules
- **linters:** add the `mobile-screenshot-status-bar` `markdownlint` rule

## 15.1.0

This release has 3 new features, 2 fixes and 1 improvement. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **linters:** add the `prefer-view-of-type` `ESLint` rule
- **release:** add an optional Android emulator leg to bump-mode releases
- **release:** add release:ci to cut a release on CI from the command line

### Fixed

- **demo-vault-helper:** show the sandbox notice when `Folder Notes` cannot be installed
- **release:** mark the guest-expanded boot wait for shellcheck

### Improved

- **bundlers:** keep identifier names in production builds ([#1](https://github.com/mnaoumov/obsidian-dev-toolkit/pull/1), thanks @Comprehensive-Jason)

## 15.0.0

This release has 1 breaking change and 2 fixes. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Breaking changes

- **deps:** take `@mnaoumov/typescript-dev-toolkit` 14 as a peer dependency

### Fixed

- **docs-site:** publish _assets attachments, and route folder and Index notes by their page
- **docs-site:** resolve the destination of a demo-vault link reference definition

## 14.3.0

This release has 1 new feature and 2 fixes. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **linters:** report a bare vault.setConfig in an integration test

### Fixed

- **docs-site:** embed a demo-vault image by its site-absolute URL
- **docs-site:** resolve a demo-vault link whose text is a code span

## 14.2.0

This release has 2 new features and 1 fix.

### New

- **workflows:** cut a plugin release on CI with the release workflow's bump input
- **linters:** check a plugin README against the four-audience skeleton

### Fixed

- **workflows:** run the release integration command through a shell

## 14.1.0

This release has 4 new features, 1 fix and 2 documentation changes. 3 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **linters:** add the `prefer-for-each-window` `ESLint` rule
- **linters:** add the hotkey-as-code `markdownlint` rule
- **linters:** report Obsidian internals declared through local interfaces, intersections and casts
- **linters:** report a cast of an Obsidian class to a local constructor type

### Fixed

- **bundlers:** model the mobile-load check window as a webview window

### Documentation

- **agents:** name Vault Caretaker, the renamed Vault Problems
- **debugging:** add a WebStorm attach guide

## 14.0.0

This release has 1 breaking change, 4 new features, 2 fixes and 1 documentation change. 6 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Breaking changes

- **deps:** take `@mnaoumov/typescript-dev-toolkit` 13 as a peer dependency

### New

- **linters:** report a whole-vault walk started before the metadata cache is ready
- **demo-films:** add demo films with the encode-demo-films command
- **performance-vault:** add a cjkShare option with planted CJK terms
- **docs-site:** highlight plugin code block languages as a mapped language

### Fixed

- **linters:** report core commands after run and press in command-name-as-code
- **demo-vault:** close a code fence only on a matching fence of at least its length

### Documentation

- **readme:** move the issue-filing block into the Support section

## 13.2.0

This release has 4 new features and 2 documentation changes. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **linters:** add the `command-name-as-code` rule for `markdownlint`
- **skills:** add the `lint` agent skill for plugin authors
- **linters:** report createElement() on any object, as the scorecard does
- **linters:** add the `command-name-as-code-in-ui` rule

### Documentation

- **readme:** link the guides on the docs site, not their source files
- **readme:** add the Support section with the Buy Me a Coffee button

## 13.1.0

This release has 11 new features, 9 fixes and 2 documentation changes. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **docs-site:** build a plugin's documentation site from its demo vault
- **linters:** forbid loading monkey-around directly
- **agent-skills:** make the plugin-author skills agent-neutral and installable in Codex
- **linters:** pair every Obsidian workaround with a canary test
- **reproducible-build:** check that the committed tree rebuilds a plugin's main.js
- **vitest-config:** fail on a `vitest` / `@vitest/coverage-v8` version mismatch in plugin configs
- **eslint-config:** report `part<N>` translation keys with `no-split-sentence-locale-keys`
- ship Claude Code skills for plugin authors with selection evals
- **plugin-checks:** warn when the directory's build script does not run the toolkit build
- **plugin-checks:** check reusable-workflow pins against the installed toolkit and add update-workflow-pins
- **plugin-checks:** check versions.json against minAppVersion and refuse to overwrite an entry

### Fixed

- **check-plugin:** read the API floor from eslint-plugin-obsidianmd 0.6 reports
- **bundlers:** stop the mobile-load check from keeping `React` builds alive
- **bundlers:** emit parcel's injected helpers before the code that calls them
- **bundlers:** load `Svelte` bundles in the mobile-load check
- **claude-plugin:** skip the gitignored evals/results report folder when checking eval cases
- **linters:** turn off rules whose advice the runtime floor forbids
- **deps:** depend on @mnaoumov/typescript-dev-toolkit 11 and run the pack smoke in CI
- **eslint-config:** stop reporting window and document in evalInObsidian closures as undeclared
- **eslint-config:** leave validate-manifest checkId off, so a listed id holding obsidian passes lint

### Documentation

- **readme:** refresh the See also comparison of similar tools
- add the `npm` package badge line to the README

## 13.0.0

This release has 2 breaking changes, 5 new features and 2 fixes. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Breaking changes

- **deps:** move onto @mnaoumov/typescript-dev-toolkit 10
- **workflows:** harden the reusable plugin workflows

### New

- **deps:** admit @mnaoumov/obsidian-lib 12 as a peer
- **plugin-checks:** check package.json and package-lock.json versions against the manifest
- **linters:** add the prefer-active-window rule, which points a bare window read to activeWindow
- **linters:** warn when `eslint-plugin-obsidianmd` resolves another `ESLint` major
- **bundlers:** check that a production main.js loads on Obsidian mobile

### Fixed

- **workflows:** quote the manifest assignments in the release tag check
- **demo-vault-coverage:** stop the first vault read timing out the suite under load

## 12.2.0

This release has 1 new feature, 2 fixes and 2 documentation changes.

### New

- **deps:** admit `obsidian-integration-testing` 18 as the optional peer

### Fixed

- **eslint-config:** stop asking demo-vault setup scripts for a `dedent` import
- **test-runners:** give `Jest`'s `jsdom` environment Node's `TextEncoder` and `TextDecoder`

### Documentation

- **demo-vault:** document the `CodeScript Toolkit` script trust the helper seeds
- **readme:** list obsidian-plugin-dev-kit under See also

## 12.1.0

This release has 2 new features. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **deps:** admit @mnaoumov/obsidian-lib 11 as a peer
- **linters:** name registerDisposable in no-direct-dispose-call reports

## 12.0.0

This release has 1 breaking change and 2 documentation changes.

### Breaking changes

- **linters:** lint the demo vault's setup scripts as source

### Documentation

- link the `stylelint` config source to its `npm` page
- keep a backslash out of the vault registry summary

## 11.0.0

This release has 1 breaking change and 4 new features. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Breaking changes

- **deps:** move to `typescript-lib` 4 and `typescript-dev-toolkit` 8

### New

- **bundlers:** deploy a development build into the open vault for obsidian-cli reload
- **plugin-release-checks:** fail when the project root has no LICENSE or README.md
- **plugin-release-checks:** warn when versions.json has no entry for the manifest version
- **linters:** opt-in `stylelint` config that allows only theme tokens

## 10.1.0

This release has 1 new feature, 1 fix and 1 documentation change. 3 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **linters:** prefer ComponentEx over the raw obsidian Component

### Fixed

- **templates:** hold the test:coverage template at 100%

### Documentation

- **changelog:** regroup the raw release notes for readers

## 10.0.0

This release has 1 breaking change and 1 fix.

### Breaking changes

- return null, not undefined, for no value

### Fixed

- **linters:** ship a no-dynamic-node-builtin-import module that parses

## 9.1.0

This release has 2 new features and 1 fix.

### New

- **test-runners:** install another plugin's released build into an integration vault
- **linters:** forbid a dynamic import() of a Node builtin in plugin source

### Fixed

- **linters:** type the no-dynamic-node-builtin-import test errors as TestCaseError

## 9.0.0

This release has 3 breaking changes, 2 new features, 3 fixes and 4 documentation changes. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Breaking changes

- **version:** restore the latest public Obsidian as the release minimum
- lint the manifest with upstream validate-manifest
- add start-obsidian-for-debugging and name the VS Code generator

### New

- **bundlers:** keep the lines of a production main.js within a line limit
- **version:** publish plugin releases before pushing the branch

### Fixed

- **bundlers:** deploy a development build into the folder named after the manifest id
- **templates:** align `dprint` braces and import order with `ESLint`
- **version:** ship manifest-beta.json as the pre-release manifest asset

### Documentation

- **changelog:** regroup the published release notes for readers
- link the changelog from the README
- add See also comparison of similar tools
- **readme:** state the supported `obsidian-lib` peer majors

## 8.2.1

This release has 1 fix.

### Fixed

- **docs:** link public Obsidian API types to official references

## 8.2.0

This release has 3 new features and 1 fix.

### New

- **lint:** require code spans for tool and service names
- analyze plugin API version requirements
- share a configurable runtime floor across lint and builds

### Fixed

- **version:** preserve the plugin minimum Obsidian version

## 8.1.0

This release has 5 new features and 1 fix. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **testing:** run desktop suites with both plugin enable timings
- generate VS Code plugin debugger configurations
- **bundlers:** inline browser workers across adapters
- add check-plugin and community directory release checks
- add deploy-to-device command for Obsidian Mobile on Android

### Fixed

- reject pre-release versions in stable plugin manifests

## 8.0.0

This release has 1 breaking change, 1 fix and 1 documentation change. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Breaking changes

- **deps:** float `typescript-dev-toolkit` to ^6

### Fixed

- **deps:** raise solid-js past two advisories, record deepmerge

### Documentation

- add issue-filing instructions for AI agents

## 7.4.0

This release has 1 new feature.

### New

- **eslint-config:** skip prefer-dedent inside evalInObsidian callbacks

## 7.3.0

This release has 1 new feature and 1 fix.

### New

- **test-runners:** rare-token tail for varied performance-vault prose

### Fixed

- **deps:** accept @mnaoumov/obsidian-lib 9 and 10 as the peer

## 7.2.0

This release has 1 new feature and 1 fix. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **test-runners:** varied Zipf-distributed prose for the performance vault

### Fixed

- **demo-vault-coverage:** skip notes the demo vault's .gitignore drops

## 7.1.1

This release has 1 fix.

### Fixed

- **deps:** accept `obsidian-lib` 8 as a required peer

## 7.1.0

This release has 1 new feature.

### New

- **test-runners:** add deterministic performance vault tooling

## 7.0.1

This release has 2 fixes.

### Fixed

- **deps:** accept `obsidian-lib` 7 as a required peer
- **`vitest`:** preserve serial projects under worker caps

## 7.0.0

This release has 1 breaking change.

### Breaking changes

- reject bare keyword bindings in shared lint configuration

## 6.0.0

This release has 1 breaking change and 1 fix.

### Breaking changes

- enforce readonly interface members in shared lint configuration

### Fixed

- **deps:** patch vulnerable transitive dependencies

## 5.3.1

This release has 1 fix.

### Fixed

- **deps:** accept `typescript-lib` 2 in development tooling

## 5.3.0

This release has 1 new feature.

### New

- **`esbuild`:** add configurable source map ignore lists

## 5.2.0

This release has 1 new feature.

### New

- **`eslint`:** add the `obsidian-dev-toolkit/no-bare-code-element` rule, which reports a bare `code` element and points UI code to `appendCodeBlock`

## 5.1.1

This release has 1 fix.

### Fixed

- **deps:** let the optional @babel/core peer admit `Babel` 8

## 5.1.0

This release has 1 new feature and 1 documentation change.

### New

- **linters:** let the plugin-name rules exclude a name

### Documentation

- name `obsidian-lib` where comments said dev-utils

## 5.0.2

This release has 1 fix.

### Fixed

- **deps:** bundle the demo-vault helper from `obsidian-lib` 6.0.2

## 5.0.1

This release has 1 fix.

### Fixed

- **deps:** bundle the demo-vault helper from `obsidian-lib` 6.0.1

## 5.0.0

This release has 1 breaking change.

### Breaking changes

- move to `obsidian-lib` 6 and rename the harness global to __obsidianLibModule

## 4.0.0

This release has 1 breaking change, 1 new feature and 1 fix. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Breaking changes

- **demo-vault-coverage:** spell the validation directives and key as `obsidian-dev-toolkit`

### New

- **demo-vault-buttons:** report a button that never rendered apart from one that never reported

### Fixed

- **`dprint`:** exclude Claude Code's tool-local settings from formatting

## 3.7.0

This release has 2 documentation changes. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Documentation

- **linters:** record why plugin-name-as-code reports inline quotations
- check guide snippets and retired `obsidian-dev-utils` references

## 3.6.0

This release has 1 new feature.

### New

- **linters:** fail lint on plugin API contract entries without schemas

## 3.5.0

This release has 1 new feature.

### New

- **linters:** fail lint on plugin names not marked as code

## 3.4.2

This release has 1 fix and 1 documentation change. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Fixed

- **vitest-config:** keep unit-test workers alive on Node 24

### Documentation

- use the approved `obsidian-dev-toolkit` logo and favicon

## 3.4.1

This release has 1 fix.

### Fixed

- **types:** type CSS module imports as their class names

## 3.4.0

This release has 1 new feature.

### New

- **demo-vault-coverage:** fail the suite on a Try it section without a code button by default

## 3.3.0

This release has 2 new features. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **demo-vault-coverage:** check that every Try it section has a code button
- **build:** keep the vitest- and harness-bound modules off the barrels

## 3.2.1

This release has 4 fixes and 1 documentation change. 4 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Fixed

- **linters:** load the `ESLint` layer without `obsidian-integration-testing`
- **bundlers:** resolve parcel packages with browser conditions and tree-shake the bundle
- **build:** load the CommonJS build of dist/lib under plain Node
- **bundlers:** load `obsidian-integration-testing` only when the hot-reload deployment runs

### Documentation

- **e2e-testing:** link obsidian-test#7 and document OBSIDIAN_CONFIG_PATH

## 3.2.0

This release has 1 new feature. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **test-runners:** add defineObsidianPluginJestConfig

## 3.1.0

This release has 1 fix.

### Fixed

- **deps:** take `obsidian-lib` 3.x or 4.x as a peer dependency, so a plugin gets one copy

## 3.0.0

This release has 1 breaking change, 4 new features, 1 fix and 3 documentation changes. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Breaking changes

- **deps:** take `typescript-dev-toolkit` 3.0.0, which keeps only nine @stylistic rules

### New

- **ci:** ship reusable plugin CI, release and attestation workflows, and a coverage badge
- support wdio-obsidian and obsidian-test e2e, and Obsidian CLI reload
- **bundlers:** build frameworks, `PostCSS`, `Tailwind`, CSS modules and wasm with every bundler
- **bundlers:** build Obsidian plugins with `vite`, rollup, `webpack` and parcel

### Fixed

- **deps:** install `typescript-dev-toolkit` for consumers, and check every published import is installed

### Documentation

- **ci:** pin the reusable workflows to 3.0.0, the release that first ships them
- **site:** show the package logo as the home page hero image
- **readme:** link the documentation site

## 2.1.0

This release has 1 documentation change. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Documentation

- add this package's documentation site

## 2.0.0

This release has 1 breaking change. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Breaking changes

- **`eslint`:** register the Obsidian rules under the `obsidian-dev-toolkit` namespace

## 1.1.0

This release has 4 new features, 1 fix and 1 documentation change. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### New

- **linters:** report locally declared Obsidian internals as an error
- **linters:** add the require-plugin-api-contract-schemas `ESLint` rule, registered off
- **linters:** merge the plugin-name-as-code rules
- **`eslint`:** merge the no-local-obsidian-internals rule

### Fixed

- **demo-vault-coverage:** report notes in the same order on every platform

### Documentation

- mark plugin names as code in comments

## 1.0.0

- Initial release as a standalone repository: the package moved out of the [`obsidian-dev-utils`](https://github.com/mnaoumov/obsidian-dev-utils) workspace with its history, and its version line restarts at `1.0.0`
