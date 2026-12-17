import { RuleTester } from 'eslint';
// eslint-disable-next-line import-x/no-rename-default -- The default export name `plugin` is too confusing.
import obsidianmd from 'eslint-plugin-obsidianmd';
import {
  describe,
  it
} from 'vitest';

import {
  MESSAGE_ID_DEPLOY_IN_UPLOAD_JOB,
  pagesDeployOwnJob
} from './pages-deploy-own-job.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  language: 'obsidianmd/plain-text',
  plugins: { obsidianmd }
});

// The one-job shape a plugin's `build-pages.yml` had before the fix.
const ONE_JOB_WORKFLOW = `name: Build GitHub Pages
on:
  workflow_dispatch:
jobs:
  build:
    runs-on: ubuntu-24.04
    environment:
      name: github-pages
    steps:
      - uses: actions/checkout@v6
      - run: npm ci
      - run: npm run docs:build
      - name: Upload Pages artifact
        uses: actions/upload-pages-artifact@fc324d3547104276b827a68afc52ff2a11cc49c9 # v5.0.0
        with:
          path: docs/dist
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346 # v5.0.1
`;

// The split shape of GitHub's starter Pages workflow.
const SPLIT_WORKFLOW = `name: Build GitHub Pages
on:
  workflow_dispatch:
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v6
      - run: npm run docs:build
      - uses: actions/upload-pages-artifact@v5
        with:
          path: docs/dist
  deploy:
    needs: build
    runs-on: ubuntu-24.04
    environment:
      name: github-pages
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v5
`;

ruleTester.run('pages-deploy-own-job', pagesDeployOwnJob, {
  invalid: [
    {
      code: ONE_JOB_WORKFLOW,
      errors: [{
        column: 15,
        data: { job: 'build' },
        endColumn: 76,
        endLine: 19,
        line: 19,
        messageId: MESSAGE_ID_DEPLOY_IN_UPLOAD_JOB
      }],
      name: 'upload and deploy in one job'
    },
    {
      code: 'jobs:\r\n  site:\r\n    steps:\r\n      - uses: "Actions/Upload-Pages-Artifact@v5"\r\n      - uses: actions/deploy-pages\r\n',
      errors: [{
        column: 15,
        data: { job: 'site' },
        endColumn: 35,
        endLine: 5,
        line: 5,
        messageId: MESSAGE_ID_DEPLOY_IN_UPLOAD_JOB
      }],
      name: 'a differently cased, quoted upload and an unpinned deploy, with CRLF line endings'
    },
    {
      code: 'jobs:\n  site:\n    steps:\n      - uses: actions/deploy-pages@v4\n      - uses: actions/upload-pages-artifact@v3\n      - uses: actions/deploy-pages@v4\n',
      errors: [
        { line: 4, messageId: MESSAGE_ID_DEPLOY_IN_UPLOAD_JOB },
        { line: 6, messageId: MESSAGE_ID_DEPLOY_IN_UPLOAD_JOB }
      ],
      name: 'every deploy step of the job, before or after the upload'
    }
  ],
  valid: [
    {
      code: SPLIT_WORKFLOW,
      name: 'upload and deploy in separate jobs'
    },
    {
      code: 'name: CI\non: push\njobs:\n  ci:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@v6\n      - run: npm run gate\n',
      name: 'a workflow with no Pages steps'
    },
    {
      code: 'jobs:\n  deploy:\n    steps:\n      - uses: actions/deploy-pages@v5\n',
      name: 'a deploy job without an upload'
    },
    {
      code: 'jobs:\n  build:\n    steps:\n      - uses: actions/upload-pages-artifact@v5\n',
      name: 'an upload job without a deploy'
    },
    {
      code: 'jobs:\n  call:\n    uses: owner/repo/.github/workflows/pages.yml@v1\n  odd:\n    steps: none\n  odder:\n    steps:\n      - a plain string\n      - run: echo\n      - uses: 1\n      - uses:\n          nested: true\n  oddest: 1\n',
      name: 'jobs that are not shaped like a job with steps'
    },
    {
      code: 'name: no jobs\non: push\n',
      name: 'a workflow without jobs'
    },
    {
      code: 'jobs: [build, deploy]\n',
      name: 'jobs that are not a map'
    },
    {
      code: '- just\n- a list\n',
      name: 'a document that is not a map'
    },
    {
      code: 'jobs:\n  build:\n    steps:\n      - uses: actions/upload-pages-artifact@v5\n      - uses: actions/deploy-pages@v5\n  : [\n',
      name: 'a file that is not valid YAML'
    }
  ]
});
