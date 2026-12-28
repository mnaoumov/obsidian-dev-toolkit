# Consumer script pattern

Consumer projects import functions from `@mnaoumov/obsidian-dev-toolkit` (the Obsidian layer) and `@mnaoumov/typescript-dev-toolkit` (the generic one) and wrap them with `wrapCliTask()`:

```typescript
// scripts/build.ts
import { build } from '@mnaoumov/obsidian-dev-toolkit/bundlers/esbuild';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';

await wrapCliTask(() => build());
```

For scripts needing argv:

```typescript
// scripts/version.ts
import {
  parseVersionArguments,
  updateVersion
} from '@mnaoumov/obsidian-dev-toolkit/version';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';
import process from 'node:process';

const [, , ...$arguments] = process.argv;
const { options, versionUpdateType } = parseVersionArguments($arguments);
await wrapCliTask(() => updateVersion(versionUpdateType, options));
```

Config scripts re-export shared configs:

```typescript
// scripts/commitlint-config.ts
export { commitlintConfig as config } from '@mnaoumov/typescript-dev-toolkit/commitlint-config';
```

The `nano-staged` config script calls `getNanoStagedConfig()` (not a bare re-export) so the pre-commit checks honor the `NANO_STAGED=0` `.env` opt-out:

```typescript
// scripts/nano-staged-config.ts
import { getNanoStagedConfig } from '@mnaoumov/typescript-dev-toolkit/nano-staged-config';

export const config = getNanoStagedConfig();
```

Every root config template under `templates/` (`commitlint.config.ts`, `eslint.config.mts.template`, `vitest.config.ts`, `.markdownlint-cli2.mjs`, `.nano-staged.mjs`) is a thin re-export of a matching `templates/scripts/*-config.ts`, which ships alongside it — so the copied templates resolve without hand-writing the `scripts/*-config.ts` logic file. See `templates/scripts/` for the full set of consumer examples.
