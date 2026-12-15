# Demo-vault docs fixtures

Two demo vaults the docs-site generator is run on. `failing` publishes text that works only inside the vault (a welcome to the demo vault, a `demoSetup.ts` call written in prose), so `generateDemoVaultDocs` fails on it; its button calling `demoSetup.ts` is left out by itself. `passing` is the same vault marked up: vault-only markers around the welcome, a site-only block in its place, the buttons in a Try it section or calling `demoSetup.ts` from a list item, which the site leaves out.
