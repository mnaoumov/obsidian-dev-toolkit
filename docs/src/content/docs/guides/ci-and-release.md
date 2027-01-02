---
title: CI and Release
description: Reusable GitHub workflows for a plugin's CI, its release from a tag and the attestation of its release assets, and a coverage badge with no external service.
---

The toolkit ships three reusable `GitHub` workflows, so a plugin repository carries a few lines that call them instead of the steps themselves. Each is an ordinary [reusable workflow](https://docs.github.com/en/actions/sharing-automations/reusing-workflows): the calling workflow owns the triggers and the permissions, and the toolkit owns the steps.

| Workflow | What it does | Trigger it from |
| --- | --- | --- |
| `obsidian-plugin-ci.yml` | Installs the dependencies, runs the gate and builds the documentation site; optionally publishes a coverage badge. | `push` and `pull_request` |
| `obsidian-plugin-release.yml` | Checks the tag, builds the plugin, archives the demo vault, publishes the `GitHub` release and attests its assets. In bump mode it first gates the default branch and cuts the release itself. | `push` of a tag, or `workflow_dispatch` |
| `obsidian-plugin-attest-release-assets.yml` | Attests the assets of a release made elsewhere, such as by `npm run release`. | `release: published` |

Each call pins the workflow to a release tag of the toolkit, which is the version number with no `v`. The workflows ship from 3.0.0 on. Pin the same version as the toolkit in your `package.json`, so the commands the workflows run (`generate-coverage-badge`, `archive-demo-vault`, `write-release-notes`) are the ones installed. [Dependabot's `github-actions` ecosystem](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/keeping-your-actions-up-to-date-with-dependabot) updates the pin along with your other actions.

`npx check-plugin` fails when a pin and the installed toolkit name different releases, and `npx update-workflow-pins` moves every pin to the installed version; see [Keep the Workflow Pins on the Installed Release](/obsidian-dev-toolkit/guides/cli-commands/#keep-the-workflow-pins-on-the-installed-release).

## How the workflows protect a release

The workflows are written so that code from a plugin's dependencies, which runs during the install and the build, cannot reach a write token or a signing identity:

1. **Every action is pinned to a full commit SHA**, with its version in a comment, so a moved tag cannot change what runs. `Dependabot` updates such pins along with the comment.
2. **Every job runs on a fixed runner image**, `ubuntu-24.04` by default (the `runs-on` input), so a new `ubuntu-latest` cannot change a build without notice.
3. **The job that runs plugin code is read-only.** It has `contents: read` and nothing else, and its checkout keeps no credentials. Only a second job, which runs no checkout, no install and no plugin code, holds the write token: in CI it publishes the coverage badge, and in a release it attests and publishes the assets the first job handed over.
4. **That second job declares no permissions of its own and takes the caller's.** `GitHub` fails a whole run before it starts when a called job asks for more than the caller grants, even if the job would be skipped, so a declared `contents: write` would break every caller that leaves the badge off and grants `read`.

## Shared inputs

`obsidian-plugin-ci.yml` and `obsidian-plugin-release.yml` set up the job the same way, from the same inputs:

| Input | Default | Meaning |
| --- | --- | --- |
| `package-manager` | `npm` | `npm`, `pnpm`, `yarn` or `bun`. `pnpm` is set up with `pnpm/action-setup`, which reads the version from the `packageManager` field of `package.json`; Yarn is set up through Corepack; Bun with `oven-sh/setup-bun`. |
| `node-version` | empty | The Node.js version. When it is empty, the version comes from `node-version-file`. |
| `node-version-file` | `.nvmrc` | The file naming the Node.js version. When it does not exist either, the latest LTS is used. |
| `install-command` | empty | The install command. When it is empty, the package manager's frozen install is used: `npm ci`, `pnpm install --frozen-lockfile`, `yarn install --immutable` (Yarn Berry, detected by `.yarnrc.yml`) or `yarn install --frozen-lockfile`, or `bun install --frozen-lockfile`. |
| `runs-on` | `ubuntu-24.04` | The runner label of every job. The attestation workflow takes it too. |

Both set `HUSKY=0`, so the install does not set up Git hooks on the runner.

## CI

```yaml
# .github/workflows/ci.yml
name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  ci:
    uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-ci.yml@15.2.0
```

The `ci` job checks out the repository, installs the dependencies, runs the gate and then `docs:build`, when `package.json` has that script. A Pages workflow runs only after a release, so without this step a page that does not build is found once the version is out. The `badge` job runs only to publish the coverage badge.

| Input | Default | Meaning |
| --- | --- | --- |
| `gate-command` | empty | The command that checks the plugin. When it is empty, it is `<package manager> run gate`, the [branch gate](https://mnaoumov.dev/typescript-dev-toolkit/guides/cli-commands/) of a toolkit project. A plugin without one names its own checks, such as `npm run lint && npm test && npm run build`. |
| `docs-site` | `true` | Build the documentation site after the gate, with the `docs:build` script. A plugin without that script skips the step. |
| `coverage-badge` | `false` | Render the coverage badge after the gate and publish it. See [Coverage badge](#coverage-badge). |
| `coverage-badge-metric` | `lines` | The figure the badge shows: `lines`, `functions`, `branches`, or `lowest` for the lowest of the three. |
| `coverage-badge-branch` | `badges` | The branch the badge is published to. |

## Release

```yaml
# .github/workflows/release.yml
name: Release

on:
  push:
    tags: ['*']

permissions:
  actions: write
  contents: write
  id-token: write
  attestations: write

jobs:
  release:
    uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-release.yml@15.2.0
```

To release, bump the version in `manifest.json`, `package.json` and `versions.json`, commit, then push a tag that is that version:

```sh
git tag 1.2.3
git push origin 1.2.3
```

Push only the tag at first, and push the branch once the job has passed:

```sh
git push origin HEAD:main
```

Obsidian reads the plugin's version from `manifest.json` on the default branch and downloads the assets of the release with that tag. A branch pushed before the release exists names a release users cannot install yet, and one whose release job then fails names it for good. The workflow is triggered by the tag alone, so it cannot push the branch for you; that step stays yours. `npm run release` does it in this order by itself.

The read-only `build` job does the following, in order:

1. **Checks the tag.** Obsidian finds a release by the version in the plugin's manifest, so a tag that is not that version is a release that never reaches anyone. The job fails unless the tag is the `version` of `manifest.json`. For a tag with a `-` in it, it compares against `manifest-beta.json` when the plugin has one.
2. **Checks the tag is on the default branch.** The tip of the default branch must be an ancestor of the tagged commit. The tag may be ahead of the branch, since the branch is pushed after the release. The job fails for a tag cut from another branch, or when the default branch has commits the tag lacks.
3. **Builds the plugin** with `build-command`, into `dist/build`. For a tag with a `-` in it, `manifest-beta.json` then replaces the built `manifest.json` when the plugin has one, because [BRAT](https://community.obsidian.md/plugins/obsidian42-brat) reads the `manifest.json` release asset, so that asset must carry the pre-release version.
4. **Archives the demo vault** when the plugin has a `demo-vault/` folder, with the toolkit's `archive-demo-vault` command, so the release carries the same archive `npm run release` attaches. See [Demo Vault](/obsidian-dev-toolkit/guides/demo-vault/).
5. **Collects the release.** Every file in `dist/build` is an asset: `main.js`, `manifest.json`, `styles.css` and the demo vault archive. An empty file is left out with a warning, because `GitHub` refuses a 0-byte asset and rolls the whole release back. The release notes are the tag's section of `CHANGELOG.md`: the lines under `## <version>` (also `## [<version>]`, `## v<version>`, or the version followed by a date) up to the next second-level heading. The last line is a `**Full Changelog**` link that compares the tag with the version before it. The toolkit's `write-release-notes` command writes them, with the same function as `npm run release`. The job fails when `CHANGELOG.md` has no such section. A plugin without a `CHANGELOG.md` gets notes generated from the changes since the previous release.

The `release` job then receives the assets and the notes, with no checkout and no install, and:

1. **Attests the assets' build provenance** with `actions/attest`, so anyone can check them with `gh attestation verify <file> --repo <owner>/<repo>`. This runs before the release is published, so a failed attestation leaves no public release behind.
2. **Publishes the release.** A tag with a `-` in it makes a pre-release. When a draft release with the tag exists already, its assets are replaced. A published release is never changed: its assets are what users downloaded and what the attestations name. When it already carries this build's assets, as a local `npm run release` leaves it, since that publishes before the pushed tag starts this run, the job downloads them, finds every asset byte for byte the same, and passes without touching the release; the demo vault archive only has to be there, because its entries are stamped with the moment it was built. Otherwise the job fails, naming the assets that are missing or different, and you release a new version instead.

Last, the `pages` job starts the documentation site build. The release is published with the workflow's `GITHUB_TOKEN`, and `GitHub` starts no workflow from an event that token raises, so a `build-pages.yml` triggered by a published release never runs for a release made here, and the docs site would keep showing the previous release. So `pages` runs `gh workflow run <pages-workflow> --ref <default branch>` itself: a `workflow_dispatch` is the one event `GITHUB_TOKEN` may raise that does start a workflow. It needs `actions: write` in the caller's permissions, as in the example above. Without that grant it prints a warning naming it and passes, since the release is public by then; start the Pages workflow by hand for that release, and add the grant (`npx check-plugin` reports a caller that lacks it). A repository without the Pages workflow gets a notice and nothing else, and a draft release starts nothing. The site is built from the default branch, which in tag mode you push after the run, so in tag mode push the branch first if the site should show the new version at once, or start the Pages workflow again once you have.

| Input | Default | Meaning |
| --- | --- | --- |
| `build-command` | empty | The command that builds the plugin into `dist/build`. When it is empty, it is `<package manager> run build`. |
| `tag` | empty | The tag to release. When it is empty, it is the pushed tag. |
| `demo-vault` | `true` | Archive `demo-vault/` into the release. It needs the toolkit installed; set it to `false` to skip the archive. |
| `attest` | `true` | Attest the assets. Without it, the caller needs only `contents: write` (and `actions: write` for `pages`). |
| `draft` | `false` | Create the release as a draft. |
| `pages-workflow` | `build-pages.yml` | The workflow `pages` starts on the default branch once the release is published. Set it to an empty string to start none. |

The toolkit's own `npm run release` (see [Commands](/obsidian-dev-toolkit/guides/cli-commands/#version-management)) bumps the version, tags and creates the release from your machine. A plugin that releases that way does not need this workflow, only the attestation one below. One that keeps this workflow on a tag trigger as well gets a green run from each local release whose build reproduces: the run rebuilds the plugin, attests its assets and, finding them identical to the published ones, leaves that release as it is.

## Release on CI

With the `bump` input set, the same workflow cuts the release itself, with the tests first, so no release leaves a developer's machine. Call it from a workflow you start by hand (available from 14.2.0):

```yaml
# .github/workflows/release.yml
name: Release

on:
  workflow_dispatch:
    inputs:
      bump:
        description: major, minor, patch, a pre-release type or an exact version
        required: true
        type: string
      dry-run:
        description: Run the gate and the release script's dry run, and push nothing
        type: boolean
        default: false

concurrency:
  group: release
  cancel-in-progress: false

permissions:
  actions: write
  contents: write
  id-token: write
  attestations: write

jobs:
  release:
    uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-release.yml@15.2.0
    with:
      bump: ${{ inputs.bump }}
      dry-run: ${{ inputs.dry-run }}
      integration-command: npm run test:integration:desktop
      android-integration-command: npm run test:integration:android
```

Start it from the repository's Actions tab, or with `gh workflow run release.yml -f bump=patch`. The `concurrency` group keeps two releases from running at once. The run goes through these jobs:

1. **`gate`** (read-only) checks out the head of the default branch, records its commit, installs, checks the installed toolkits and runs `gate-command`. The toolkit check is `check-toolkits` from `@mnaoumov/typescript-dev-toolkit` 19.1.0 or later: it refuses what the release script's own preflight would refuse in `prepare`, an `@mnaoumov/*-toolkit` package behind the published one or a `node_modules` that differs from `package-lock.json`, so a stale toolkit fails the run before the suites and not after them. With an older toolkit installed, the step says so and passes. When `integration-command` is set, it installs `xvfb` and the libraries Electron loads, and runs the command under `xvfb-run`, so a desktop integration suite has a display. The runner has no Obsidian installed, so on a Linux CI runner `defineObsidianPluginVitestConfig` points its desktop projects at a downloaded copy: the latest public installer and app (`obsidianInstallerVersion` and `obsidianVersion` `public-latest`, or `OBSIDIAN_VERSION` when it is set), with the Electron sandbox off, which the runner refuses. A plugin needs no `editContext` of its own for it. The step passes the job's `GITHUB_TOKEN` to the command, so looking up the release list is not held to the anonymous API rate limit. It refuses a `bump` that is not `major`, `minor`, `patch`, `premajor`, `preminor`, `prepatch`, `prerelease` or an `x.y.z[-suffix]` version, and refuses `tag` and `draft` beside `bump`.
2. **`android`** (read-only) runs after `gate`, and only when `android-integration-command` is set. It checks out the gated commit, installs, builds with `build-command`, enables KVM, installs the Android SDK, creates an `obsidian_test` AVD on `system-images;android-36;google_apis;x86_64` (16 GB data partition, 4 cores, 4 GB RAM, a 412x915 screen at 160 dpi), boots it with the flags `obsidian-integration-testing` boots with (up to 4 minutes, with one retry on a wiped data partition; when both attempts fail, the job fails and prints `emulator.log`), installs the APK of the newest published Obsidian release, and runs the command. The emulator log, logcat and the stack dumps the guest wrote to `/data/anr` when a process hung are uploaded as the `android-logs` artifact whatever the outcome. When the input is empty the job is skipped and the run is unchanged. Since `prepare` waits for it, the job adds its whole time to the run: on a plugin with seven Android tests it took 4 minutes, 1.5 of them creating and booting the emulator. **It works in a private repository too, only slower:** `GitHub` gives one a runner with 2 cores and about 13 GB of free disk, where the emulator boots in 1.5 to 2 minutes instead of under one. The emulator needs 28 GB, so on a `GitHub`-hosted runner with less the job first removes preinstalled toolchains (the Android NDK, CodeQL, .NET and the Haskell `ghcup`). An `android-integration-command` that needs one of them has to install it itself.
3. **`prepare`** (read-only) runs once `gate` passed and `android` passed or was skipped. It checks out the same commit and runs the plugin's release script, `release` when `package.json` has one and `version` otherwise, with `<bump> --no-release --no-checks --no-changelog-editing`. That writes the version files and the changelog from the commit messages, commits and tags, and pushes nothing. `--no-checks` only skips the gate `gate` already ran on that commit: the build and the community directory checks still run. The release script gets the job's read-only token as `GH_TOKEN`, because it lists the repository's merged pull requests with `gh` to credit their authors in the changelog. That works in a public repository only: a private one needs `pull-requests: read`, which the job does not ask for, since asking would fail every caller that does not grant it, so release a private plugin with `npm run release` on your machine. The commit and its tag leave the job as a `git bundle` artifact.
4. **`push-tag`** holds the write token and runs no plugin code. It refuses the bundle unless the release commit's only parent is the gated commit, the commit changes nothing but `manifest.json`, `manifest-beta.json`, `package.json`, `package-lock.json`, `versions.json` and `CHANGELOG.md`, and the default branch still points at the gated commit. Then it pushes the tag alone.
5. **`build`** and **`release`** release that tag exactly as in tag mode.
6. **`publish-branch`** holds the write token and runs no plugin code. Once the release is public, it checks that the default branch has not moved, and fast-forwards it to the release commit. So the branch never names a release that does not exist, the same order `npm run release` keeps.
7. **`pages`** then starts the Pages workflow on the default branch, as in tag mode, so the site is built from the release commit.

With `dry-run` on, `prepare` runs the release script with `--dry-run` as well and the run stops there: nothing is committed, tagged, pushed or published, and the run's summary says what the release would have been.

| Input | Default | Meaning |
| --- | --- | --- |
| `bump` | empty | `major`, `minor`, `patch`, `premajor`, `preminor`, `prepatch`, `prerelease` or an exact version. Empty releases a pushed tag, as above. |
| `dry-run` | `false` | Stop after the release script's dry run. |
| `probe` | `false` | Try the gate and the suites out and end green whatever they say, as below. It needs `bump` and `dry-run`. |
| `gate-command` | empty | The command that checks the plugin, as in CI. When it is empty, it is `<package manager> run gate`. |
| `integration-command` | empty | A command run after the gate under a virtual display, such as `npm run test:integration:desktop`. Nothing runs when it is empty, so the lint rule `obsidian-dev-toolkit/release-runs-integration-tests` reports a plugin that has a suite and leaves this or the next input out. |
| `android-integration-command` | empty | A command run in the `android` job against an Android emulator with Obsidian installed, such as `npm run test:integration:android`. The job is skipped when it is empty. |

The tag and the branch are pushed with `GITHUB_TOKEN`, so a branch protection rule or ruleset that refuses that token's pushes to the default branch fails `publish-branch`. The release is public by then, so fast-forward the branch to the tag by hand. A push made with `GITHUB_TOKEN` starts no other workflow, so a tag-push release workflow beside this one does not release the tag again. The issues the release carries are not closed by the workflow, because that would put an `issues: write` token beside the plugin's installed dependencies; `release:ci` below closes them.

### Probe a suite on the CI runner

`GitHub` mails you about every red run, so trying a suite out on the runner until it passes fills your inbox with failures you expected. A probe runs the same gate and suites, and is green whatever they say. Put it in the caller on a branch of its own, so the default branch keeps a workflow that fails when it should:

```yaml
# .github/workflows/release.yml, on the branch only
jobs:
  release:
    uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-release.yml@main
    with:
      bump: patch
      dry-run: true
      probe: true
      integration-command: npm run test:integration:desktop
      android-integration-command: npm run test:integration:android
```

Push the branch, start it with `gh workflow run release.yml --ref <branch> -f bump=patch -f dry-run=true`, and read the outcomes when it ends:

```bash
gh run download <run-id> -n probe-result
cat probe-result.json
```

```json
{ "sha": "0c96972...", "gate": "success", "integration": "failure", "android-integration": "success" }
```

The same table is in the run's summary. A probe differs from a plain dry run in four ways:

1. It checks out the branch that started it, not the default branch, so a fix can be tried before it is merged.
2. A failed gate or desktop suite does not keep the Android suite from running.
3. It stops after the suites: the release script does not run.
4. It does not check the installed toolkits, because it releases nothing.

A suite with no command is `skipped`. A failure outside the tests, such as an install that fails or an emulator that does not boot, still makes the run red, because nothing was measured then.

### Start a release from your machine

`release:ci` starts the workflow, follows the run it started and, once the run is green, closes the issues the release carries, the step the workflow leaves out. The template ships it as `scripts/version/release-ci.ts`; run it as `"release:ci": "node scripts/version/release-ci.ts"`:

```bash
npm run release:ci patch
```

It needs `gh` signed in with access to the repository, and `origin` pointing at it. First it makes the same toolkit check as the `gate` job, on your own checkout, and starts nothing when a toolkit is outdated or `node_modules` differs from `package-lock.json`, printing each problem with its fix. So pull and run `npm ci` before it, and push a toolkit update before you run it again, because the workflow releases the head of the default branch. Then it lists the workflow's dispatch runs, runs `gh workflow run release.yml -f bump=<bump>`, and follows the first run that was not listed before, so it never takes an older run for its own, printing each job's state as it changes. On green it takes the one tag that appeared on `origin` during the run, fetches it, and posts `Fixed in` / `Implemented in <release URL>` on each issue the release closes, with your own `gh` login. It then reads `manifest.json` at the new tag and sets the repository description on `GitHub` to its `description` with `gh repo edit --description`, unless it already says that, because editing the description needs admin rights no workflow token has. A failure to close an issue or to set the description is printed and does not fail the command, because the release is already public.

| Flag | Meaning |
| --- | --- |
| `--dry-run` | Sets the workflow's `dry-run` input. Nothing is published and no issue is closed. |
| `--ref <branch>` | The branch to run the workflow file from. The workflow still releases the head of the default branch. |
| `--workflow <file>` | The workflow file, when it is not `release.yml`. |

It exits 0 when the release is published (or a dry run is green), 1 when the run is red, naming the failed jobs, and 2 when the arguments are wrong, the toolkit check refused, the run could not be started, found or read, or its new tag could not be told. The logic is `releaseOnCi` (`@mnaoumov/obsidian-dev-toolkit/release-ci`) and the command is `runReleaseCiCli` (`@mnaoumov/obsidian-dev-toolkit/release-ci-cli`).

## Attest release assets

```yaml
# .github/workflows/attest-release-assets.yml
name: Attest Release Assets

on:
  release:
    types: [published]

permissions:
  contents: read
  id-token: write
  attestations: write

jobs:
  attest:
    uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-attest-release-assets.yml@15.2.0
```

It downloads the assets of the published release and attests their build provenance. Its `tag` input names another release to attest; by default it is the release that triggered the run. Its job asks for exactly the three permissions above.

## Coverage badge

The badge shows the coverage your tests measure, rendered by the toolkit as an SVG in the shields.io style, with no external service. It reads `coverage/lcov.info`, the report the toolkit's `testCoverage` writes.

Turn it on in the CI call, and let that job push:

```yaml
permissions:
  contents: write

jobs:
  ci:
    uses: mnaoumov/obsidian-dev-toolkit/.github/workflows/obsidian-plugin-ci.yml@15.2.0
    with:
      coverage-badge: true
```

Every run renders the badge after the gate, so a pull request whose coverage report is missing fails there. On a push to the default branch, the badge is committed as `coverage.svg` to the `badges` branch, which holds nothing else. Its commits carry `[skip ci]`, and no commit is made when the badge has not changed. Show it in the README:

```markdown
[![Coverage](https://raw.githubusercontent.com/<owner>/<repo>/badges/coverage.svg)](https://github.com/<owner>/<repo>/actions/workflows/ci.yml)
```

To render it locally, run the `generate-coverage-badge` command after a coverage run. It writes `coverage/coverage-badge.svg`, inside the folder a project already ignores, so a local run leaves no changed file behind:

```sh
npm run test:coverage
npx generate-coverage-badge
```

| Flag | Default | Meaning |
| --- | --- | --- |
| `--lcov=<path>` | `coverage/lcov.info` | The lcov report to read. |
| `--output=<path>` | `coverage/coverage-badge.svg` | Where to write the SVG. |
| `--metric=<metric>` | `lines` | `lines`, `functions`, `branches` or `lowest`. |
| `--label=<text>` | `coverage` | The text on the left half of the badge. |

The figure is rounded down to one decimal, so a project at 99.96% shows 99.9% rather than 100%. A kind of coverage with nothing to measure counts as fully covered. The color follows the shields.io scale: bright green at 100%, then green from 90%, yellow-green from 80%, yellow from 70%, orange from 60% and red below.

The same badge is available from a script, through `generateCoverageBadge`:

```typescript
import { generateCoverageBadge } from '@mnaoumov/obsidian-dev-toolkit/test-runners/coverage-badge';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';

await wrapCliTask(async () => {
  await generateCoverageBadge({ metric: 'lowest', outputPath: 'docs/coverage.svg' });
});
```
