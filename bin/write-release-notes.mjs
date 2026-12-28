#!/usr/bin/env node

// The `write-release-notes` command. The logic lives in `src/release-notes-cli.ts`, built into `dist/`.
import process from 'node:process';

import { runWriteReleaseNotesCli } from '../dist/lib/esm/release-notes-cli.mjs';

process.exitCode = await runWriteReleaseNotesCli(process.argv.slice(2));
