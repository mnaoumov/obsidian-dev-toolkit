// The reusable workflows plugins call (`.github/workflows/obsidian-plugin-*.yml`): their inputs, the steps two of them
// must keep identical, and their shell steps, each run under bash the way a runner runs it, with `gh` faked and the
// badge branch pushed to a local repository.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {
  delimiter,
  join,
  resolve
} from 'node:path';
import process from 'node:process';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';
import { parse } from 'yaml';

interface BinCallsResult {
  readonly calls: string[];
  readonly result: StepResult;
}

interface PublishResult {
  readonly calls: string[];
  readonly result: StepResult;
}

interface ReleaseStepResult {
  readonly outputs: Record<string, string>;
  readonly result: StepResult;
}

interface StepResult {
  readonly output: string;
  readonly status: null | number;
}

interface Workflow {
  readonly jobs: Record<string, WorkflowJob>;
  readonly on: WorkflowTriggers;
}

interface WorkflowCall {
  readonly inputs: Record<string, WorkflowInput>;
}

interface WorkflowInput {
  readonly default: boolean | string;
  readonly description: string;
  readonly type: 'boolean' | 'string';
}

interface WorkflowJob {
  readonly 'env'?: Record<string, string>;
  readonly 'if'?: string;
  readonly 'needs'?: string | string[];
  readonly 'permissions'?: Record<string, string>;
  readonly 'runs-on': string;
  readonly 'steps': WorkflowStep[];
}

interface WorkflowStep {
  readonly 'continue-on-error'?: string;
  readonly 'env'?: Record<string, string>;
  readonly 'if'?: string;
  readonly 'name': string;
  readonly 'run'?: string;
  readonly 'timeout-minutes'?: number;
  readonly 'uses'?: string;
  readonly 'with'?: Record<string, boolean | number | string>;
}

interface WorkflowTriggers {
  readonly workflow_call: WorkflowCall;
}

const WORKFLOWS_FOLDER = resolve(import.meta.dirname, '../.github/workflows');
const REUSABLE_WORKFLOWS = ['obsidian-plugin-ci.yml', 'obsidian-plugin-release.yml', 'obsidian-plugin-attest-release-assets.yml'];
const BADGE_CONDITION = 'inputs.coverage-badge && github.event_name == \'push\' && github.ref == format(\'refs/heads/{0}\', github.event.repository.default_branch)';
const SHARED_SETUP_STEPS = ['Resolve settings', 'Setup pnpm', 'Setup Bun', 'Enable Corepack', 'Setup Node.js'];
const PROBE_JOBS = ['probe-result'];
const RELEASE_CODE_JOBS = ['gate', 'android', 'prepare', 'build'];
const RELEASE_WRITE_JOBS = ['push-tag', 'release', 'publish-branch', 'pages'];
const BASH = findBash();
// Every case under bash spawns processes, which a full gate slows by an order of magnitude while the other test projects
// run beside it: measured alone at 0.1-1.5 s a case and 6-9 s a badge case, under the gate one case took 5.5 s and one
// badge case 37 s. So the budgets are sized for a loaded full run, not for the file alone.
const BASH_TIMEOUT_IN_MILLISECONDS = 60_000;
const GIT_TIMEOUT_IN_MILLISECONDS = 180_000;

function findBash(): null | string {
  if (process.platform !== 'win32') {
    return 'bash';
  }
  // Git for Windows ships the bash a Windows developer has; `git --exec-path` is `<git>/<mingw>/libexec/git-core`.
  const execPath = spawnSync('git', ['--exec-path'], { encoding: 'utf-8' }).stdout.trim();
  const bash = execPath ? join(execPath, '../../../bin/bash.exe') : '';
  return bash && existsSync(bash) ? bash : null;
}

function getJobStep(workflow: Workflow, jobName: string, name: string): WorkflowStep {
  const step = workflow.jobs[jobName]?.steps.find((candidate) => candidate.name === name);
  if (!step) {
    throw new Error(`No step '${name}' in the job '${jobName}'.`);
  }
  return step;
}

function getRun(workflow: Workflow, name: string): string {
  const { run } = getStep(workflow, name);
  if (run === undefined) {
    throw new Error(`Step '${name}' runs no script.`);
  }
  return run;
}

function getStep(workflow: Workflow, name: string): WorkflowStep {
  const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);
  const step = steps.find((candidate) => candidate.name === name);
  if (!step) {
    throw new Error(`No step '${name}'.`);
  }
  return step;
}

function parseOutputs(text: string): Record<string, string> {
  return Object.fromEntries(
    text.split('\n').filter((line) => line.includes('=')).map((line) => {
      const index = line.indexOf('=');
      return [line.slice(0, index), line.slice(index + 1)];
    })
  );
}

// The calls a fake command logged, one a line; none when it was never called.
async function readCalls(logPath: string): Promise<string[]> {
  const text = existsSync(logPath) ? await readFile(logPath, 'utf-8') : '';
  return text ? text.trim().split('\n') : [];
}

async function readWorkflow(name: string): Promise<Workflow> {
  return parse(await readWorkflowText(name)) as Workflow;
}

async function readWorkflowText(name: string): Promise<string> {
  return readFile(join(WORKFLOWS_FOLDER, name), 'utf-8');
}

// The runner's default shell for `run`.
function runStep(script: string, cwd: string, env: Record<string, string>): StepResult {
  const result = spawnSync(BASH ?? 'bash', ['--noprofile', '--norc', '-e', '-c', script], {
    cwd,
    encoding: 'utf-8',
    env: { ...process.env, ...env }
  });
  return { output: `${result.stdout}${result.stderr}`, status: result.status };
}

function toPosix(path: string): string {
  return path.replaceAll('\\', '/');
}

describe('the reusable workflows', () => {
  it.each(REUSABLE_WORKFLOWS)(
    '%s should be callable, with every input described and defaulted',
    async (name) => {
      const workflow = await readWorkflow(name);
      const inputs = Object.entries(workflow.on.workflow_call.inputs);
      expect(inputs.length).toBeGreaterThan(0);
      for (const [inputName, input] of inputs) {
        expect(input.description, inputName).not.toBe('');
        expect(typeof input.default, inputName).toBe(input.type);
      }
    }
  );

  it('should keep the settings and setup steps of CI and release identical', async () => {
    const ci = await readWorkflow('obsidian-plugin-ci.yml');
    const release = await readWorkflow('obsidian-plugin-release.yml');
    for (const jobName of RELEASE_CODE_JOBS) {
      for (const name of [...SHARED_SETUP_STEPS, 'Install dependencies']) {
        expect(getJobStep(release, jobName, name), `${jobName}: ${name}`).toEqual(getStep(ci, name));
      }
    }
    // The release's Gate step also has an id and a `continue-on-error`, for a probe.
    expect(getJobStep(release, 'gate', 'Gate')).toMatchObject(getStep(ci, 'Gate'));
    for (const name of ['package-manager', 'node-version', 'node-version-file', 'install-command', 'gate-command', 'runs-on']) {
      expect(release.on.workflow_call.inputs[name], name).toEqual(ci.on.workflow_call.inputs[name]);
    }
  });

  it('should publish the badge only on a push to the default branch', async () => {
    const ci = await readWorkflow('obsidian-plugin-ci.yml');
    expect(getStep(ci, 'Upload the coverage badge').if).toBe(BADGE_CONDITION);
    expect(ci.jobs['badge']?.if).toBe(BADGE_CONDITION);
    expect(ci.jobs['badge']?.needs).toBe('ci');
  });

  describe('the release modes', () => {
    it('should run gate and prepare only in bump mode, and push nothing on a dry run', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      expect(release.jobs['gate']?.if).toBe('inputs.bump != \'\' || inputs.probe');
      expect(release.jobs['prepare']?.needs).toEqual(['gate', 'android']);
      expect(release.jobs['prepare']?.if).toBe(
        // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
        '${{ !cancelled() && !inputs.probe && needs.gate.result == \'success\' && (needs.android.result == \'success\' || needs.android.result == \'skipped\') }}'
      );
      expect(release.jobs['push-tag']?.needs).toEqual(['gate', 'prepare']);
      expect(release.jobs['push-tag']?.if).toBe(
        // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
        '${{ !cancelled() && inputs.bump != \'\' && !inputs.dry-run && needs.prepare.result == \'success\' }}'
      );
    });

    it('should run the Android leg only in bump mode with a command, on the gated commit', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      expect(release.on.workflow_call.inputs['android-integration-command']?.default).toBe('');
      expect(release.jobs['android']?.needs).toBe('gate');
      expect(release.jobs['android']?.if).toBe('inputs.bump != \'\' && inputs.android-integration-command != \'\'');
      // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
      expect(getJobStep(release, 'android', 'Checkout').with?.['ref']).toBe('${{ needs.gate.outputs.base-sha }}');
      expect(getJobStep(release, 'android', 'Build')).toEqual(getJobStep(release, 'build', 'Build'));
    });

    it('should let only the tests of a probe fail, on the branch that started it', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      expect(release.on.workflow_call.inputs['probe']?.default).toBe(false);
      // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
      expect(getJobStep(release, 'gate', 'Checkout').with?.['ref']).toBe('${{ inputs.probe && github.ref || github.event.repository.default_branch }}');
      const tolerant = Object.values(release.jobs).flatMap((job) => job.steps).filter((step) => step['continue-on-error'] !== undefined);
      expect(tolerant.map((step) => step.name)).toEqual(['Gate', 'Run the integration tests', 'Run the Android integration tests']);
      for (const step of tolerant) {
        // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
        expect(step['continue-on-error'], step.name).toBe('${{ inputs.probe }}');
      }
      expect(release.jobs['probe-result']?.needs).toEqual(['gate', 'android']);
      // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
      expect(release.jobs['probe-result']?.if).toBe('${{ !cancelled() && inputs.probe }}');
    });

    it('should build and release a pushed tag in tag mode, and the tag push-tag pushed in bump mode', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      expect(release.jobs['build']?.needs).toBe('push-tag');
      expect(release.jobs['build']?.if).toBe(
        // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
        '${{ !cancelled() && (needs.push-tag.result == \'success\' || (needs.push-tag.result == \'skipped\' && inputs.bump == \'\' && !inputs.probe)) }}'
      );
      expect(release.jobs['release']?.needs).toEqual(['push-tag', 'build']);
      // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
      expect(release.jobs['release']?.if).toBe('${{ !cancelled() && needs.build.result == \'success\' }}');
      expect(release.jobs['publish-branch']?.needs).toEqual(['gate', 'push-tag', 'release']);
      expect(release.jobs['publish-branch']?.if).toBe(
        // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
        '${{ !cancelled() && inputs.bump != \'\' && needs.release.result == \'success\' }}'
      );
    });

    it('should start the documentation site build after the release, and after the branch moved in bump mode', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      expect(release.on.workflow_call.inputs['pages-workflow']?.default).toBe('build-pages.yml');
      expect(release.jobs['pages']?.needs).toEqual(['release', 'publish-branch']);
      expect(release.jobs['pages']?.if).toBe(
        // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
        '${{ !cancelled() && inputs.pages-workflow != \'\' && !inputs.draft && needs.release.result == \'success\' && (needs.publish-branch.result == \'success\' || (needs.publish-branch.result == \'skipped\' && inputs.bump == \'\')) }}'
      );
    });
  });

  describe('hardening', () => {
    it.each(REUSABLE_WORKFLOWS)('%s should pin every action to a full commit SHA, with its version in a comment', async (name) => {
      const text = await readWorkflowText(name);
      const usesLines = text.split('\n').filter((line) => /^\s*(?:-\s+)?uses:/.test(line));
      expect(usesLines.length).toBeGreaterThan(0);
      for (const line of usesLines) {
        expect(line).toMatch(/uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
      }
    });

    it.each(REUSABLE_WORKFLOWS)('%s should run every job on the pinned runner input', async (name) => {
      const workflow = await readWorkflow(name);
      expect(workflow.on.workflow_call.inputs['runs-on']?.default).toBe('ubuntu-24.04');
      for (const [jobName, job] of Object.entries(workflow.jobs)) {
        // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
        expect(job['runs-on'], jobName).toBe('${{ inputs.runs-on }}');
      }
    });

    it.each(REUSABLE_WORKFLOWS)('%s should check out without keeping the credentials', async (name) => {
      const workflow = await readWorkflow(name);
      const checkouts = Object.values(workflow.jobs).flatMap((job) => job.steps).filter((step) => step.uses?.startsWith('actions/checkout@') ?? false);
      for (const checkout of checkouts) {
        expect(checkout.with?.['persist-credentials']).toBe(false);
      }
    });

    it.each([
      ['obsidian-plugin-ci.yml', ['ci'], ['badge']],
      ['obsidian-plugin-release.yml', [...RELEASE_CODE_JOBS, ...PROBE_JOBS], RELEASE_WRITE_JOBS]
    ])('%s should run the plugin code read-only in %j, and only %j without a checkout or an install', async (name, codeJobs, writeJobs) => {
      const workflow = await readWorkflow(name);
      expect(Object.keys(workflow.jobs).sort()).toEqual([...codeJobs, ...writeJobs].sort());
      for (const codeJob of codeJobs) {
        expect(workflow.jobs[codeJob]?.permissions, codeJob).toEqual({ contents: 'read' });
      }
      for (const writeJob of writeJobs) {
        expect(workflow.jobs[writeJob]?.permissions, writeJob).toBeUndefined();
        const writeSteps = workflow.jobs[writeJob]?.steps ?? [];
        expect(writeSteps.length, writeJob).toBeGreaterThan(0);
        for (const step of writeSteps) {
          expect(step.uses ?? '', step.name).not.toMatch(/^actions\/(?:checkout|setup-node)@/);
          expect(step.run ?? '', step.name).not.toMatch(/\b(?:npm|npx|pnpm|yarn|bun)\b/);
        }
      }
    });
  });
});

describe.skipIf(BASH === null)('the workflow steps under bash', { timeout: BASH_TIMEOUT_IN_MILLISECONDS }, () => {
  let folder = '';

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'github-workflows-'));
  });

  afterEach(async () => {
    // A fake emulator that has just been killed can hold its log for a moment more on Windows.
    await rm(folder, { force: true, maxRetries: 10, recursive: true });
  });

  describe('Resolve settings', () => {
    async function resolveSettings(env: Record<string, string>): Promise<Record<string, string>> {
      const ci = await readWorkflow('obsidian-plugin-ci.yml');
      const outputPath = join(folder, 'output');
      await writeFile(outputPath, '');
      const result = runStep(getRun(ci, 'Resolve settings'), folder, {
        GITHUB_OUTPUT: toPosix(outputPath),
        INSTALL_COMMAND: '',
        NODE_VERSION: '',
        NODE_VERSION_FILE: '.nvmrc',
        PACKAGE_MANAGER: 'npm',
        ...env
      });
      expect(result.status, result.output).toBe(0);
      return parseOutputs(await readFile(outputPath, 'utf-8'));
    }

    it.each([
      ['npm', { cache: 'npm', exec: 'npx --no-install', install: 'npm ci', run: 'npm run' }],
      ['pnpm', { cache: 'pnpm', exec: 'pnpm exec', install: 'pnpm install --frozen-lockfile', run: 'pnpm run' }],
      ['yarn', { cache: 'yarn', exec: 'yarn run', install: 'yarn install --frozen-lockfile', run: 'yarn run' }],
      ['bun', { cache: '', exec: 'bun x', install: 'bun install --frozen-lockfile', run: 'bun run' }]
    ])('should derive the %s commands', async (packageManager, expected) => {
      expect(await resolveSettings({ PACKAGE_MANAGER: packageManager })).toMatchObject(expected);
    });

    it('should install with --immutable under Yarn Berry', async () => {
      await writeFile(join(folder, '.yarnrc.yml'), '');
      expect(await resolveSettings({ PACKAGE_MANAGER: 'yarn' })).toMatchObject({ install: 'yarn install --immutable' });
    });

    it('should take the caller\'s install command', async () => {
      expect(await resolveSettings({ INSTALL_COMMAND: 'npm install' })).toMatchObject({ install: 'npm install' });
    });

    it('should refuse an unknown package manager', async () => {
      const ci = await readWorkflow('obsidian-plugin-ci.yml');
      const result = runStep(getRun(ci, 'Resolve settings'), folder, {
        GITHUB_OUTPUT: toPosix(join(folder, 'output')),
        PACKAGE_MANAGER: 'deno'
      });
      expect(result.status).toBe(1);
      expect(result.output).toContain('::error::Unknown package-manager \'deno\'');
    });

    it('should prefer node-version, then the version file, then the latest LTS', async () => {
      expect(await resolveSettings({ NODE_VERSION: '24' })).toMatchObject({ 'node-version': '24', 'node-version-file': '' });
      expect(await resolveSettings({})).toMatchObject({ 'node-version': 'lts/*', 'node-version-file': '' });
      await writeFile(join(folder, '.nvmrc'), '24\n');
      expect(await resolveSettings({})).toMatchObject({ 'node-version': '', 'node-version-file': '.nvmrc' });
    });
  });

  describe('Gate and Build', () => {
    it.each([
      ['obsidian-plugin-ci.yml', 'Gate', 'GATE_COMMAND', 'gate'],
      ['obsidian-plugin-release.yml', 'Build', 'BUILD_COMMAND', 'build']
    ])('%s %s should run the package manager\'s script, or the caller\'s command', async (name, step, variable, script) => {
      const run = getRun(await readWorkflow(name), step);
      const echo = { RUN: 'echo pm-run' };
      expect(runStep(run, folder, { ...echo, [variable]: '' }).output).toBe(`pm-run ${script}\n`);
      expect(runStep(run, folder, { ...echo, [variable]: 'echo own command' }).output).toBe('own command\n');
    });
  });

  describe('Check the toolkits', () => {
    async function runToolkitCheck(exec: string, hasCommand = true): Promise<StepResult> {
      if (hasCommand) {
        await mkdir(join(folder, 'node_modules', '.bin'), { recursive: true });
        await writeFile(join(folder, 'node_modules', '.bin', 'check-toolkits'), '');
      }
      await writeFile(join(folder, 'exec.sh'), exec);
      return runStep(getRun(await readWorkflow('obsidian-plugin-release.yml'), 'Check the toolkits'), folder, { EXEC: 'bash exec.sh' });
    }

    it('should run straight after the install, before the gate and the suites, and not for a probe', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const names = release.jobs['gate']?.steps.map((step) => step.name) ?? [];
      const index = names.indexOf('Check the toolkits');
      expect(names.slice(index - 1, index + 2)).toEqual(['Install dependencies', 'Check the toolkits', 'Gate']);
      // eslint-disable-next-line no-template-curly-in-string -- The workflow's own expression syntax.
      expect(getJobStep(release, 'gate', 'Check the toolkits').if).toBe('${{ !inputs.probe }}');
    });

    it('should pass when the installed command accepts the toolkits', async () => {
      const result = await runToolkitCheck('echo "ran $*"\n');
      expect(result).toEqual({ output: 'ran check-toolkits\n', status: 0 });
    });

    it('should fail when the installed command refuses them', async () => {
      const result = await runToolkitCheck('echo "1. outdated"\nexit 1\n');
      expect(result.status).toBe(1);
      expect(result.output).toContain('1. outdated\n::error::The release preflight would refuse the installed toolkits');
    });

    it('should pass without running anything when the installed toolkit has no such command', async () => {
      const result = await runToolkitCheck('echo ran\nexit 1\n', false);
      expect(result.status).toBe(0);
      expect(result.output).toContain('::notice::The installed @mnaoumov/typescript-dev-toolkit has no check-toolkits command');
      expect(result.output).not.toContain('ran');
    });
  });

  describe('Build the documentation site', () => {
    async function runDocsBuild(packageJson: null | Record<string, unknown>): Promise<StepResult> {
      if (packageJson) {
        await writeFile(join(folder, 'package.json'), JSON.stringify(packageJson));
      }
      return runStep(getRun(await readWorkflow('obsidian-plugin-ci.yml'), 'Build the documentation site'), folder, { RUN: 'echo pm-run' });
    }

    it('should run after the gate unless the caller turns it off', async () => {
      const ci = await readWorkflow('obsidian-plugin-ci.yml');
      const names = ci.jobs['ci']?.steps.map((step) => step.name) ?? [];
      expect(names.indexOf('Build the documentation site')).toBe(names.indexOf('Gate') + 1);
      expect(getStep(ci, 'Build the documentation site').if).toBe('inputs.docs-site');
      expect(ci.on.workflow_call.inputs['docs-site']?.default).toBe(true);
    });

    it('should build the site of a plugin with a docs:build script', async () => {
      const result = await runDocsBuild({ scripts: { 'docs:build': 'node scripts/docs-build.ts' }, type: 'module' });
      expect(result).toEqual({ output: 'pm-run docs:build\n', status: 0 });
    });

    it.each([
      ['no such script', { scripts: { build: 'x' } }],
      ['no scripts', {}],
      ['no package.json', null]
    ])('should pass a plugin with %s', async (_name, packageJson) => {
      const result = await runDocsBuild(packageJson);
      expect(result.status).toBe(0);
      expect(result.output).toContain('no documentation site to build');
    });
  });

  describe('Check the release inputs', () => {
    async function runInputCheck(env: Record<string, string>): Promise<StepResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      return runStep(getRun(release, 'Check the release inputs'), folder, { BUMP: 'patch', DRAFT: 'false', DRY_RUN: 'false', PROBE: 'false', TAG_INPUT: '', ...env });
    }

    it.each(['major', 'minor', 'patch', 'premajor', 'preminor', 'prepatch', 'prerelease', '1.2.3', '1.3.0-beta.1'])('should accept the bump %s', async (bump) => {
      const result = await runInputCheck({ BUMP: bump });
      expect(result.status, result.output).toBe(0);
    });

    it.each(['huge', 'v1.2.3', '1.2', '1.2.3; rm -rf /'])('should refuse the bump %s', async (bump) => {
      const result = await runInputCheck({ BUMP: bump });
      expect(result.status).toBe(1);
      expect(result.output).toContain(`::error::The bump '${bump}' is not major`);
    });

    it('should accept a probe only as a dry run of a bump', async () => {
      const probe = await runInputCheck({ DRY_RUN: 'true', PROBE: 'true' });
      expect(probe.status, probe.output).toBe(0);
      for (const env of [{ PROBE: 'true' }, { BUMP: '', DRY_RUN: 'true', PROBE: 'true' }]) {
        const result = await runInputCheck(env);
        expect(result.status).toBe(1);
        expect(result.output).toContain('::error::A probe releases nothing');
      }
    });

    it('should refuse a tag or a draft in bump mode', async () => {
      const withTag = await runInputCheck({ TAG_INPUT: '1.2.3' });
      expect(withTag.status).toBe(1);
      expect(withTag.output).toContain('::error::The tag input releases an existing tag');
      const asDraft = await runInputCheck({ DRAFT: 'true' });
      expect(asDraft.status).toBe(1);
      expect(asDraft.output).toContain('::error::Bump mode moves the default branch');
    });
  });

  describe('Write the outcomes', () => {
    it('should write the outcome of each test run of a probe to the artifact and the summary', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const summary = join(folder, 'summary.md');
      const result = runStep(getRun(release, 'Write the outcomes'), folder, {
        ANDROID_OUTCOME: 'skipped',
        BASE_SHA: 'abc123',
        GATE_OUTCOME: 'success',
        GITHUB_STEP_SUMMARY: toPosix(summary),
        INTEGRATION_OUTCOME: 'failure',
        RUNNER_TEMP: toPosix(folder)
      });
      expect(result.status, result.output).toBe(0);
      expect(JSON.parse(await readFile(join(folder, 'probe-result.json'), 'utf-8'))).toEqual({
        'android-integration': 'skipped',
        'gate': 'success',
        'integration': 'failure',
        'sha': 'abc123'
      });
      expect(await readFile(summary, 'utf-8')).toContain('| Integration | failure |');
    });
  });

  // Each case spawns a few git processes, which take seconds on Windows.
  describe('Make the release commit', { timeout: GIT_TIMEOUT_IN_MILLISECONDS }, () => {
    it('should be the one step of its job that gets the token, which the release script reads the merged pull requests with', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const prepare = release.jobs['prepare'];
      const stepsWithToken = prepare?.steps.filter((step) => Object.values(step.env ?? {}).some((value) => value.includes('github.token'))) ?? [];
      expect(stepsWithToken.map((step) => step.name)).toEqual(['Make the release commit']);
      expect(stepsWithToken[0]?.env?.['GH_TOKEN']).toMatch(/^\$\{\{ github\.token \}\}$/);
      expect(prepare?.env).not.toHaveProperty('GH_TOKEN');
    });

    async function makeReleaseCommit(env: Record<string, string>, scripts: Record<string, string>): Promise<StepResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      await writeFile(join(folder, 'package.json'), JSON.stringify({ scripts }));
      spawnSync('git', ['init', '-q', '-b', 'detached', folder]);
      return runStep(getRun(release, 'Make the release commit'), folder, {
        BUMP: 'minor',
        DEFAULT_BRANCH: 'main',
        DRY_RUN: 'false',
        GIT_CONFIG_GLOBAL: join(folder, 'gitconfig'),
        GIT_CONFIG_NOSYSTEM: '1',
        PACKAGE_MANAGER: 'npm',
        RUN: 'echo pm-run',
        ...env
      });
    }

    beforeEach(async () => {
      await writeFile(join(folder, 'gitconfig'), '');
    });

    it('should run the version script with npm\'s separator, on a branch named like the default branch', async () => {
      const result = await makeReleaseCommit({}, { version: 'node scripts/version.ts' });
      expect(result.status, result.output).toBe(0);
      expect(result.output).toBe('pm-run version -- minor --no-release --no-checks --no-changelog-editing\n');
      const branch = spawnSync('git', ['-C', folder, 'symbolic-ref', '--short', 'HEAD'], { encoding: 'utf-8' }).stdout.trim();
      expect(branch).toBe('main');
    });

    it('should prefer the release script, pass the arguments as they are to other package managers, and add --dry-run', async () => {
      const result = await makeReleaseCommit({ DRY_RUN: 'true', PACKAGE_MANAGER: 'pnpm' }, { release: 'node scripts/release.ts', version: 'x' });
      expect(result.status, result.output).toBe(0);
      expect(result.output).toBe('pm-run release minor --no-release --no-checks --no-changelog-editing --dry-run\n');
    });
  });

  // Each case spawns a few dozen git processes, which take seconds on Windows.
  describe('Push the release', { timeout: GIT_TIMEOUT_IN_MILLISECONDS }, () => {
    const REPOSITORY = 'owner/plugin';
    const TOKEN = 'token';
    let baseSha = '';
    let remote = '';
    let work = '';

    function git(cwd: string, ...$arguments: string[]): string {
      const result = spawnSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...$arguments], {
        encoding: 'utf-8',
        env: { ...process.env, GIT_CONFIG_GLOBAL: join(folder, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' }
      });
      return result.stdout.trim();
    }

    // Makes the release commit on top of `parent`, changing `files`, tags it 1.2.3 and bundles it the way `prepare` does.
    async function makeRelease(files: Record<string, string>, parent = baseSha): Promise<void> {
      git(work, 'switch', '-q', '--detach', parent);
      for (const [file, content] of Object.entries(files)) {
        await writeFile(join(work, file), content);
      }
      git(work, 'add', '.');
      git(work, 'commit', '-q', '-m', 'chore: release 1.2.3');
      git(work, 'tag', '-a', '1.2.3', '-m', '1.2.3');
      await mkdir(join(folder, 'workspace', 'release-bundle'), { recursive: true });
      git(work, 'bundle', 'create', join(folder, 'workspace', 'release-bundle', 'release.bundle'), 'refs/tags/1.2.3', `^${baseSha}`);
    }

    async function runReleaseStep(name: string, env: Record<string, string> = {}): Promise<ReleaseStepResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const outputPath = join(folder, 'output');
      await writeFile(outputPath, '');
      const runnerTemporary = join(folder, 'runner-temp');
      await mkdir(runnerTemporary, { recursive: true });
      const result = runStep(getRun(release, name), join(folder, 'workspace'), {
        BASE_SHA: baseSha,
        DEFAULT_BRANCH: 'main',
        GH_TOKEN: TOKEN,
        GIT_CONFIG_GLOBAL: join(folder, 'gitconfig'),
        GIT_CONFIG_NOSYSTEM: '1',
        GITHUB_OUTPUT: toPosix(outputPath),
        GITHUB_REPOSITORY: REPOSITORY,
        GITHUB_WORKSPACE: toPosix(join(folder, 'workspace')),
        RUNNER_TEMP: toPosix(runnerTemporary),
        TAG: '1.2.3',
        ...env
      });
      return { outputs: parseOutputs(await readFile(outputPath, 'utf-8')), result };
    }

    // A remote whose main holds a base commit, and a clone of it to make the release commits in.
    beforeEach(async () => {
      remote = join(folder, 'remote.git');
      work = join(folder, 'work');
      await mkdir(join(folder, 'workspace'), { recursive: true });
      // The steps reach github.com; this sends that URL to the local repository instead.
      await writeFile(
        join(folder, 'gitconfig'),
        `[url "${toPosix(remote)}"]\n\tinsteadOf = https://x-access-token:${TOKEN}@github.com/${REPOSITORY}.git\n`
      );
      spawnSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
      spawnSync('git', ['init', '-q', '-b', 'main', work]);
      await writeFile(join(work, 'manifest.json'), '{"version":"1.2.2"}');
      await writeFile(join(work, 'main.ts'), 'code');
      git(work, 'add', '.');
      git(work, 'commit', '-q', '-m', 'base');
      git(work, 'push', '-q', remote, 'main');
      baseSha = git(work, 'rev-parse', 'HEAD');
    }, GIT_TIMEOUT_IN_MILLISECONDS);

    it('should push the tag of a release commit that only bumps the version, and then move the branch to it', async () => {
      await makeRelease({ 'CHANGELOG.md': '## 1.2.3\n', 'manifest.json': '{"version":"1.2.3"}', 'versions.json': '{}' });
      const commit = git(work, 'rev-parse', 'HEAD');
      const checked = await runReleaseStep('Check the release commit');
      expect(checked.result.status, checked.result.output).toBe(0);
      expect(checked.outputs).toEqual({ commit, tag: '1.2.3' });

      const pushed = await runReleaseStep('Push the tag');
      expect(pushed.result.status, pushed.result.output).toBe(0);
      expect(git(remote, 'rev-parse', '1.2.3^{commit}')).toBe(commit);
      expect(git(remote, 'rev-parse', 'main')).toBe(baseSha);

      const published = await runReleaseStep('Publish the default branch', { COMMIT: commit });
      expect(published.result.status, published.result.output).toBe(0);
      expect(git(remote, 'rev-parse', 'main')).toBe(commit);
    });

    it('should bundle the one tag on the release commit, and refuse a release commit without one', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const outputPath = join(folder, 'output');
      const env = { BASE_SHA: baseSha, GITHUB_OUTPUT: toPosix(outputPath), RUNNER_TEMP: toPosix(folder) };
      git(work, 'commit', '-q', '--allow-empty', '-m', 'chore: release 1.2.3');
      await writeFile(outputPath, '');
      const untagged = runStep(getRun(release, 'Bundle the release commit'), work, env);
      expect(untagged.status).toBe(1);
      expect(untagged.output).toContain('::error::The release script should leave exactly one tag on the release commit, and it left: none.');

      git(work, 'tag', '-a', '1.2.3', '-m', '1.2.3');
      const bundled = runStep(getRun(release, 'Bundle the release commit'), work, env);
      expect(bundled.status, bundled.output).toBe(0);
      expect(parseOutputs(await readFile(outputPath, 'utf-8'))).toEqual({ tag: '1.2.3' });
      const heads = git(work, 'bundle', 'list-heads', join(folder, 'release.bundle'));
      expect(heads.split(' ', 2)[1]).toBe('refs/tags/1.2.3');
    });

    it('should refuse a release commit whose parent is not the gated commit', async () => {
      git(work, 'commit', '-q', '--allow-empty', '-m', 'not gated');
      await makeRelease({ 'manifest.json': '{"version":"1.2.3"}' }, git(work, 'rev-parse', 'HEAD'));
      const { result } = await runReleaseStep('Check the release commit');
      expect(result.status).toBe(1);
      expect(result.output).toContain(`::error::The release commit ${git(work, 'rev-parse', 'HEAD')} should have the gated commit ${baseSha} as its only parent`);
      expect(git(remote, 'tag', '--list')).toBe('');
    });

    it('should refuse a release commit that changes more than the version files', async () => {
      await makeRelease({ 'main.ts': 'changed', 'manifest.json': '{"version":"1.2.3"}' });
      const { result } = await runReleaseStep('Check the release commit');
      expect(result.status).toBe(1);
      expect(result.output).toContain('::error::The release commit changes more than the version files: main.ts.');
    });

    it('should refuse when the default branch moved since the gate', async () => {
      await makeRelease({ 'manifest.json': '{"version":"1.2.3"}' });
      git(work, 'switch', '-q', '-C', 'main', baseSha);
      git(work, 'commit', '-q', '--allow-empty', '-m', 'later');
      git(work, 'push', '-q', remote, 'main');
      const { result } = await runReleaseStep('Check the release commit');
      expect(result.status).toBe(1);
      expect(result.output).toContain(`::error::main moved from the gated commit ${baseSha}`);
    });

    it.each(['', '-x', '1.2.3;x', 'refs/heads/main'])('should refuse the tag name \'%s\'', async (tag) => {
      const { result } = await runReleaseStep('Check the release commit', { TAG: tag });
      expect(result.status).toBe(1);
      expect(result.output).toContain('is not a version tag.');
    });

    it('should leave the default branch alone when it moved during the release', async () => {
      await makeRelease({ 'manifest.json': '{"version":"1.2.3"}' });
      const commit = git(work, 'rev-parse', 'HEAD');
      git(work, 'push', '-q', remote, 'refs/tags/1.2.3');
      git(work, 'switch', '-q', '-C', 'main', baseSha);
      git(work, 'commit', '-q', '--allow-empty', '-m', 'later');
      git(work, 'push', '-q', remote, 'main');
      const later = git(work, 'rev-parse', 'HEAD');
      const { result } = await runReleaseStep('Publish the default branch', { COMMIT: commit });
      expect(result.status).toBe(1);
      expect(result.output).toContain(`::error::main moved from ${baseSha} to ${later} while the release ran`);
      expect(git(remote, 'rev-parse', 'main')).toBe(later);
    });
  });

  describe('Check the tag', () => {
    async function runTagCheck(tag: string): Promise<null | number> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      return runStep(getRun(release, 'Check the tag'), folder, { TAG: tag }).status;
    }

    beforeEach(async () => {
      await writeFile(join(folder, 'manifest.json'), JSON.stringify({ version: '1.2.3' }));
    });

    it('should pass a tag that is the manifest version', async () => {
      expect(await runTagCheck('1.2.3')).toBe(0);
    });

    it('should fail a tag that is not', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const result = runStep(getRun(release, 'Check the tag'), folder, { TAG: 'v1.2.3' });
      expect(result.status).toBe(1);
      expect(result.output).toContain('::error::The tag \'v1.2.3\' is not the version in manifest.json (\'1.2.3\')');
    });

    it('should check a pre-release tag against manifest-beta.json', async () => {
      await writeFile(join(folder, 'manifest-beta.json'), JSON.stringify({ version: '1.3.0-beta.1' }));
      expect(await runTagCheck('1.3.0-beta.1')).toBe(0);
      expect(await runTagCheck('1.3.0-beta.2')).toBe(1);
    });

    it('should check a pre-release tag against manifest.json without a manifest-beta.json', async () => {
      await writeFile(join(folder, 'manifest.json'), JSON.stringify({ version: '1.3.0-beta.1' }));
      expect(await runTagCheck('1.3.0-beta.1')).toBe(0);
    });
  });

  describe('Use the pre-release manifest', () => {
    async function useManifest(tag: string): Promise<unknown> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const result = runStep(getRun(release, 'Use the pre-release manifest'), folder, { TAG: tag });
      expect(result.status, result.output).toBe(0);
      const manifest: unknown = JSON.parse(await readFile(join(folder, 'dist/build/manifest.json'), 'utf-8'));
      return manifest;
    }

    beforeEach(async () => {
      await mkdir(join(folder, 'dist/build'), { recursive: true });
      await writeFile(join(folder, 'manifest.json'), JSON.stringify({ version: '1.2.3' }));
      await writeFile(join(folder, 'dist/build/manifest.json'), JSON.stringify({ version: '1.2.3' }));
    });

    it('should ship manifest-beta.json as the asset for a pre-release tag', async () => {
      await writeFile(join(folder, 'manifest-beta.json'), JSON.stringify({ version: '1.3.0-beta.1' }));
      expect(await useManifest('1.3.0-beta.1')).toEqual({ version: '1.3.0-beta.1' });
    });

    it('should keep the built manifest for a stable tag, or without a manifest-beta.json', async () => {
      expect(await useManifest('1.3.0-beta.1')).toEqual({ version: '1.2.3' });
      await writeFile(join(folder, 'manifest-beta.json'), JSON.stringify({ version: '1.3.0-beta.1' }));
      expect(await useManifest('1.2.3')).toEqual({ version: '1.2.3' });
    });
  });

  // Each case spawns a handful of git processes, which take seconds on Windows.
  describe('Check the tag is on the default branch', { timeout: GIT_TIMEOUT_IN_MILLISECONDS }, () => {
    async function runBranchCheck(defaultBranch: string): Promise<StepResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      return runStep(getRun(release, 'Check the tag is on the default branch'), folder, {
        DEFAULT_BRANCH: defaultBranch,
        GIT_CONFIG_GLOBAL: join(folder, 'gitconfig'),
        GIT_CONFIG_NOSYSTEM: '1',
        TAG: '1.2.3'
      });
    }

    function git(...$arguments: string[]): string {
      return spawnSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@t', ...$arguments], { encoding: 'utf-8' }).stdout.trim();
    }

    // A main commit, a tagged release commit on top of it, and a commit on another branch.
    beforeEach(async () => {
      await writeFile(join(folder, 'gitconfig'), '');
      git('init', '-q', '-b', 'main');
      git('commit', '-q', '--allow-empty', '-m', 'base');
      git('update-ref', 'refs/remotes/origin/main', 'HEAD');
      git('switch', '-q', '-c', 'other');
      git('commit', '-q', '--allow-empty', '-m', 'other');
      git('update-ref', 'refs/remotes/origin/other', 'HEAD');
      git('switch', '-q', 'main');
      git('commit', '-q', '--allow-empty', '-m', 'release');
    }, GIT_TIMEOUT_IN_MILLISECONDS);

    it('should pass a tag ahead of the default branch, or at its tip', async () => {
      const ahead = await runBranchCheck('main');
      expect(ahead.status, ahead.output).toBe(0);
      git('update-ref', 'refs/remotes/origin/main', 'HEAD');
      const atTip = await runBranchCheck('main');
      expect(atTip.status, atTip.output).toBe(0);
    });

    it('should fail a tag that is not built on top of the default branch', async () => {
      git('update-ref', 'refs/remotes/origin/main', 'refs/remotes/origin/other');
      const result = await runBranchCheck('main');
      expect(result.status).toBe(1);
      expect(result.output).toContain('::error::The tag \'1.2.3\' is not built on top of origin/main');
    });

    it('should fail when the default branch cannot be found', async () => {
      const result = await runBranchCheck('trunk');
      expect(result.status).toBe(1);
      expect(result.output).toContain('::error::Cannot find the default branch (origin/trunk)');
    });
  });

  describe('Collect the release', () => {
    const COMPARE_LINK = '**Full Changelog**: https://github.com/owner/plugin/compare/1.2.2...1.2.3';

    // Stands in for the installed command: it gives the notes in `written-notes.md`, and fails without that file.
    async function collect(): Promise<StepResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      await writeFile(join(folder, 'exec.sh'), '[ "$1" = write-release-notes ] && [ "$2" = 1.2.3 ] && cp written-notes.md "$3"\n');
      return runStep(getRun(release, 'Collect the release'), folder, { EXEC: 'bash exec.sh', RUNNER_TEMP: toPosix(join(folder, 'runner-temp')), TAG: '1.2.3' });
    }

    async function readNotes(): Promise<string> {
      return readFile(join(folder, 'runner-temp', 'release', 'notes.md'), 'utf-8');
    }

    beforeEach(async () => {
      await mkdir(join(folder, 'dist', 'build'), { recursive: true });
      await writeFile(join(folder, 'dist', 'build', 'main.js'), 'main');
      await writeFile(join(folder, 'dist', 'build', 'manifest.json'), '{}');
      await writeFile(join(folder, 'dist', 'build', 'styles.css'), '');
    });

    it('should collect every non-empty file in dist/build, and generate the notes without a CHANGELOG.md', async () => {
      const result = await collect();
      expect(result.status, result.output).toBe(0);
      expect(result.output).toContain('::warning::Leaving out dist/build/styles.css');
      expect(result.output).toContain('::notice::There is no CHANGELOG.md');
      expect(existsSync(join(folder, 'runner-temp', 'release', 'assets', 'main.js'))).toBe(true);
      expect(existsSync(join(folder, 'runner-temp', 'release', 'assets', 'manifest.json'))).toBe(true);
      expect(existsSync(join(folder, 'runner-temp', 'release', 'assets', 'styles.css'))).toBe(false);
      expect(existsSync(join(folder, 'runner-temp', 'release', 'notes.md'))).toBe(false);
    });

    it('should fail when dist/build has nothing to release', async () => {
      await rm(join(folder, 'dist'), { recursive: true });
      const result = await collect();
      expect(result.status).toBe(1);
      expect(result.output).toContain('::error::dist/build has no file to release.');
    });

    it('should take the notes from the installed write-release-notes command', async () => {
      await writeFile(join(folder, 'CHANGELOG.md'), '# CHANGELOG\n');
      await writeFile(join(folder, 'written-notes.md'), `- a fix\n\n${COMPARE_LINK}\n`);
      const result = await collect();
      expect(result.status, result.output).toBe(0);
      expect(await readNotes()).toBe(`- a fix\n\n${COMPARE_LINK}\n`);
    });

    it('should accept the commits link of a first release', async () => {
      await writeFile(join(folder, 'CHANGELOG.md'), '# CHANGELOG\n');
      await writeFile(join(folder, 'written-notes.md'), `- a fix\n\n${COMPARE_LINK.replace('compare/1.2.2...', 'commits/')}\n`);
      const result = await collect();
      expect(result.status, result.output).toBe(0);
    });

    it('should fail when the command fails, as it does without a section for the tag', async () => {
      await writeFile(join(folder, 'CHANGELOG.md'), '# CHANGELOG\n');
      const result = await collect();
      expect(result.status).toBe(1);
      expect(result.output).toContain('::error::The release notes of 1.2.3 could not be written');
    });

    it('should refuse notes that do not end with the compare link', async () => {
      await writeFile(join(folder, 'CHANGELOG.md'), '# CHANGELOG\n');
      await writeFile(join(folder, 'written-notes.md'), `${COMPARE_LINK}\n\n- a fix\n`);
      const result = await collect();
      expect(result.status).toBe(1);
      expect(result.output).toContain('do not end with the **Full Changelog** compare link');
    });
  });

  describe('Free disk space for the emulator', () => {
    async function freeDiskSpace(availableInGb: number): Promise<BinCallsResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const log = join(folder, 'sudo.log');
      // Functions rather than files on PATH: Git's bash puts its own `df` ahead of whatever PATH it is started with.
      const fakes = `df() { echo Avail; echo " ${String(availableInGb)}G"; }\nsudo() { echo "$*" >> "${toPosix(log)}"; }\n`;
      const result = runStep(fakes + getRun(release, 'Free disk space for the emulator'), folder, { ANDROID_HOME: '/sdk', REQUIRED_DISK_IN_GB: '28' });
      return { calls: await readCalls(log), result };
    }

    it('should run only on a runner GitHub hosts, before the system image is downloaded', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      expect(getJobStep(release, 'android', 'Free disk space for the emulator').if).toBe('runner.environment == \'github-hosted\'');
      const names = release.jobs['android']?.steps.map((step) => step.name) ?? [];
      expect(names.indexOf('Free disk space for the emulator')).toBeLessThan(names.indexOf('Create the AVD'));
    });

    it('should remove the unused toolchains when the data partition would not fit', async () => {
      const { calls, result } = await freeDiskSpace(13);
      expect(result.status, result.output).toBe(0);
      expect(calls).toEqual(['rm -rf /sdk/ndk /opt/hostedtoolcache/CodeQL /usr/local/.ghcup /usr/share/dotnet']);
    });

    it('should remove nothing when there is room', async () => {
      const { calls, result } = await freeDiskSpace(28);
      expect(result.status, result.output).toBe(0);
      expect(calls).toEqual([]);
    });
  });

  describe('Boot the emulator', () => {
    // What the fake emulator does in each attempt: `boot` boots, `die` exits at once, `hang` runs without ever booting.
    async function boot(attempts: ('boot' | 'die' | 'hang')[]): Promise<BinCallsResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const binFolder = join(folder, 'bin');
      const emulatorFolder = join(folder, 'emulator');
      const log = join(folder, 'attempts.log');
      const answered = toPosix(join(folder, 'answered'));
      const booted = toPosix(join(folder, 'booted'));
      await mkdir(binFolder, { recursive: true });
      await mkdir(emulatorFolder, { recursive: true });
      await writeFile(log, '');
      // A booted one lives until `adb` has answered, so nothing holds the folder once the step ends.
      const actions = {
        boot: `touch "${booted}"; until [ -f "${answered}" ]; do sleep 0.1; done`,
        die: 'echo "FATAL | Not enough space"; exit 1',
        hang: 'exec sleep 60'
      };
      const cases = attempts.map((attempt, index) => `${String(index + 1)}) ${actions[attempt]} ;;`);
      await writeFile(
        join(emulatorFolder, 'emulator'),
        `#!/usr/bin/env bash\necho "$*" >> "${toPosix(log)}"\ncase "$(grep -c . "${toPosix(log)}")" in\n${cases.join('\n')}\nesac\n`,
        { mode: 0o755 }
      );
      await writeFile(
        join(binFolder, 'adb'),
        `#!/usr/bin/env bash\nif [ "$3" = sys.boot_completed ] && [ -f "${booted}" ]; then touch "${answered}"; printf '1\\r\\n'; fi\n`,
        { mode: 0o755 }
      );
      const result = runStep(getRun(release, 'Boot the emulator'), folder, {
        ANDROID_HOME: toPosix(folder),
        AVD_NAME: 'obsidian_test',
        BOOT_TIMEOUT_IN_SECONDS: '10',
        PATH: `${binFolder}${delimiter}${process.env['PATH'] ?? ''}`
      });
      return { calls: await readCalls(log), result };
    }

    it('should give both attempts time within the step\'s own limit', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const ATTEMPTS = 2;
      const SECONDS_PER_MINUTE = 60;
      const attemptTimeoutInSeconds = Number(release.jobs['android']?.env?.['BOOT_TIMEOUT_IN_SECONDS']);
      const stepTimeoutInMinutes = getJobStep(release, 'android', 'Boot the emulator')['timeout-minutes'] ?? 0;
      expect(attemptTimeoutInSeconds).toBeGreaterThan(0);
      expect(stepTimeoutInMinutes * SECONDS_PER_MINUTE).toBeGreaterThan(ATTEMPTS * attemptTimeoutInSeconds);
    });

    it('should boot once when the first attempt boots', async () => {
      const { calls, result } = await boot(['boot']);
      expect(result.status, result.output).toBe(0);
      expect(calls).toHaveLength(1);
      expect(calls[0]).not.toContain('-wipe-data');
    });

    it.each(
      [
        ['died', 'die', 'The emulator exited before it booted.'],
        ['hung', 'hang', 'The emulator did not boot in 10 seconds.']
      ] as const
    )('should retry once with a wiped data partition when the first attempt %s', async (_name, attempt, warning) => {
      const { calls, result } = await boot([attempt, 'boot']);
      expect(result.status, result.output).toBe(0);
      expect(result.output).toContain(`::warning::${warning}`);
      expect(calls).toHaveLength(2);
      expect(calls[1]).toContain('-wipe-data');
    });

    it('should fail with the emulator\'s log when neither attempt boots', async () => {
      const { calls, result } = await boot(['die', 'die']);
      expect(result.status).toBe(1);
      expect(calls).toHaveLength(2);
      expect(result.output).toContain('FATAL | Not enough space');
      expect(result.output).toContain('::error::The emulator did not boot in two attempts.');
    });
  });

  describe('Capture the emulator log', () => {
    async function capture(adbCommands: string): Promise<BinCallsResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const binFolder = join(folder, 'bin');
      const log = join(folder, 'adb.log');
      await mkdir(binFolder, { recursive: true });
      await writeFile(log, '');
      await writeFile(join(binFolder, 'adb'), `#!/usr/bin/env bash\necho "$*" >> "${toPosix(log)}"\n${adbCommands}\n`, { mode: 0o755 });
      const result = runStep(getRun(release, 'Capture the emulator log'), folder, {
        PATH: `${binFolder}${delimiter}${process.env['PATH'] ?? ''}`
      });
      return { calls: await readCalls(log), result };
    }

    it('should save logcat and pull the stack dumps as root', async () => {
      const { calls, result } = await capture('if [ "$1" = logcat ]; then echo "a log line"; fi');
      expect(result.status, result.output).toBe(0);
      expect(calls).toEqual(['logcat -d', 'root', 'pull /data/anr anr']);
      expect(await readFile(join(folder, 'logcat.txt'), 'utf-8')).toBe('a log line\n');
    });

    it('should not fail the job when the guest does not answer', async () => {
      const { calls, result } = await capture('exit 1');
      expect(result.status, result.output).toBe(0);
      expect(calls).toHaveLength(3);
    });

    it('should upload every file it writes', async () => {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const paths = String(getJobStep(release, 'android', 'Upload the emulator log').with?.['path']).trim().split('\n');
      expect(paths).toEqual(['logcat.txt', 'emulator.log', 'anr']);
    });
  });

  describe('Find the Obsidian APK', () => {
    interface ReleaseFlags {
      readonly draft?: boolean;
      readonly prerelease?: boolean;
    }

    async function findApk(releases: unknown[]): Promise<ReleaseStepResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const binFolder = join(folder, 'bin');
      await mkdir(binFolder, { recursive: true });
      const releasesPath = join(folder, 'releases-fixture.json');
      await writeFile(releasesPath, JSON.stringify(releases));
      // `gh api` answers with the fixture, as the releases endpoint would.
      await writeFile(join(binFolder, 'gh'), `#!/usr/bin/env bash\ncat "${toPosix(releasesPath)}"\n`, { mode: 0o755 });
      const outputPath = join(folder, 'output');
      await writeFile(outputPath, '');
      const result = runStep(getRun(release, 'Find the Obsidian APK'), folder, {
        GITHUB_OUTPUT: toPosix(outputPath),
        PATH: `${binFolder}${delimiter}${process.env['PATH'] ?? ''}`
      });
      return { outputs: parseOutputs(await readFile(outputPath, 'utf-8')), result };
    }

    function makeRelease(tag: string, assetNames: string[], flags: ReleaseFlags = {}): unknown {
      return {
        assets: assetNames.map((name) => ({
          // eslint-disable-next-line camelcase -- The field name of the GitHub releases API.
          browser_download_url: `https://example.com/${tag}/${name}`,
          name
        })),
        draft: flags.draft ?? false,
        prerelease: flags.prerelease ?? false
      };
    }

    it('should take the newest published release that carries an APK', async () => {
      const { outputs, result } = await findApk([
        makeRelease('v1.16.0', ['Obsidian-1.16.0.apk'], { draft: true }),
        makeRelease('v1.15.2', ['Obsidian-1.15.2.apk'], { prerelease: true }),
        makeRelease('v1.15.1', ['obsidian-1.15.1.tar.gz']),
        makeRelease('v1.15.0', ['obsidian-1.15.0.tar.gz', 'Obsidian-1.15.0.apk']),
        makeRelease('v1.14.4', ['Obsidian-1.14.4.apk'])
      ]);
      expect(result.status, result.output).toBe(0);
      expect(outputs['url']).toBe('https://example.com/v1.15.0/Obsidian-1.15.0.apk');
    });

    it('should fail when no published release carries an APK', async () => {
      const { outputs, result } = await findApk([makeRelease('v1.15.1', ['obsidian-1.15.1.tar.gz'])]);
      expect(result.status).toBe(1);
      expect(result.output).toContain('::error::No published obsidianmd/obsidian-releases release among the newest 30 carries an APK.');
      expect(outputs['url']).toBeUndefined();
    });
  });

  describe('Publish the release', () => {
    let ghLog = '';
    let publishedFolder = '';

    async function publish(env: Record<string, string>, existingRelease: 'draft' | 'none' | 'published' = 'none'): Promise<PublishResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const binFolder = join(folder, 'bin');
      await mkdir(binFolder, { recursive: true });
      // Records every call; `gh release view` succeeds only for an existing release, printing whether it is a draft, and
      // `gh release download` copies the published assets into its `--dir`.
      const view = existingRelease === 'none' ? 'exit 1' : `echo ${String(existingRelease === 'draft')}; exit 0`;
      await writeFile(
        join(binFolder, 'gh'),
        `#!/usr/bin/env bash\necho "$*" >> "${toPosix(ghLog)}"\nif [ "$2" = view ]; then ${view}; fi\n`
          + `if [ "$2" = download ]; then cp -R "${toPosix(publishedFolder)}/." "$7"; fi\n`,
        { mode: 0o755 }
      );
      const result = runStep(getRun(release, 'Publish the release'), folder, {
        DRAFT: 'false',
        GITHUB_REPOSITORY: 'owner/plugin',
        PATH: `${binFolder}${delimiter}${process.env['PATH'] ?? ''}`,
        RUNNER_TEMP: toPosix(join(folder, 'runner-temp')),
        TAG: '1.2.3',
        ...env
      });
      const ghLogText = existsSync(ghLog) ? await readFile(ghLog, 'utf-8') : '';
      const calls = ghLogText ? ghLogText.trim().split('\n') : [];
      return { calls, result };
    }

    beforeEach(async () => {
      ghLog = join(folder, 'gh.log');
      publishedFolder = join(folder, 'published');
      await mkdir(join(folder, 'release', 'assets'), { recursive: true });
      await mkdir(publishedFolder, { recursive: true });
      await writeFile(join(folder, 'release', 'assets', 'main.js'), 'main');
      await writeFile(join(folder, 'release', 'assets', 'manifest.json'), '{}');
    });

    it('should create the release with the generated notes when there are none from CHANGELOG.md', async () => {
      const { calls, result } = await publish({});
      expect(result.status, result.output).toBe(0);
      expect(calls).toEqual([
        'release view 1.2.3 --repo owner/plugin --json isDraft --jq .isDraft',
        'release create 1.2.3 release/assets/main.js release/assets/manifest.json --repo owner/plugin --title 1.2.3 --generate-notes --verify-tag'
      ]);
    });

    it('should create the release with the CHANGELOG.md notes', async () => {
      await writeFile(join(folder, 'release', 'notes.md'), '- a fix\n');
      const { calls } = await publish({});
      expect(calls.at(-1)).toBe(
        'release create 1.2.3 release/assets/main.js release/assets/manifest.json --repo owner/plugin --title 1.2.3 --notes-file release/notes.md --verify-tag'
      );
    });

    it('should make a pre-release of a tag with a dash, and a draft on request', async () => {
      const { calls } = await publish({ DRAFT: 'true', TAG: '1.3.0-beta.1' });
      expect(calls.at(-1)).toBe(
        'release create 1.3.0-beta.1 release/assets/main.js release/assets/manifest.json --repo owner/plugin --title 1.3.0-beta.1 --generate-notes --verify-tag --prerelease --draft'
      );
    });

    it('should replace the assets of a draft release', async () => {
      const { calls, result } = await publish({}, 'draft');
      expect(result.status, result.output).toBe(0);
      expect(calls.at(-1)).toBe('release upload 1.2.3 release/assets/main.js release/assets/manifest.json --repo owner/plugin --clobber');
    });

    it('should leave a release published with this build\'s assets as it is, and pass', async () => {
      // The demo vault archive is stamped with the moment it was built, so only its presence is compared.
      await writeFile(join(folder, 'release', 'assets', 'plugin-demo-vault.zip'), 'built on CI');
      await writeFile(join(publishedFolder, 'main.js'), 'main');
      await writeFile(join(publishedFolder, 'manifest.json'), '{}');
      await writeFile(join(publishedFolder, 'plugin-demo-vault.zip'), 'built locally');
      const { calls, result } = await publish({}, 'published');
      expect(result.status, result.output).toBe(0);
      expect(result.output).toContain('The release \'1.2.3\' is already published with this build\'s assets');
      expect(calls).toEqual([
        'release view 1.2.3 --repo owner/plugin --json isDraft --jq .isDraft',
        `release download 1.2.3 --repo owner/plugin --dir ${toPosix(join(folder, 'runner-temp'))}/published-release`
      ]);
    });

    it('should refuse a published release whose assets differ from or lack this build\'s', async () => {
      await writeFile(join(publishedFolder, 'main.js'), 'another main');
      const { calls, result } = await publish({}, 'published');
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        '::error::The release \'1.2.3\' is already published, and its assets are not this build\'s (missing: manifest.json; different: main.js).'
      );
      expect(calls).toHaveLength(2);
    });

    it('should refuse a published release missing the demo vault archive', async () => {
      await writeFile(join(folder, 'release', 'assets', 'plugin-demo-vault.zip'), 'built on CI');
      await writeFile(join(publishedFolder, 'main.js'), 'main');
      await writeFile(join(publishedFolder, 'manifest.json'), '{}');
      const { result } = await publish({}, 'published');
      expect(result.status).toBe(1);
      expect(result.output).toContain('(missing: plugin-demo-vault.zip; different: none)');
    });
  });

  describe('Start the documentation site build', () => {
    async function startPagesBuild(ghScript: string): Promise<PublishResult> {
      const release = await readWorkflow('obsidian-plugin-release.yml');
      const binFolder = join(folder, 'bin');
      const ghLog = join(folder, 'gh.log');
      await mkdir(binFolder, { recursive: true });
      await writeFile(join(binFolder, 'gh'), `#!/usr/bin/env bash\necho "$*" >> "${toPosix(ghLog)}"\n${ghScript}\n`, { mode: 0o755 });
      const result = runStep(getRun(release, 'Start the documentation site build'), folder, {
        DEFAULT_BRANCH: 'main',
        GITHUB_REPOSITORY: 'owner/plugin',
        PAGES_WORKFLOW: 'build-pages.yml',
        PATH: `${binFolder}${delimiter}${process.env['PATH'] ?? ''}`
      });
      const ghLogText = existsSync(ghLog) ? await readFile(ghLog, 'utf-8') : '';
      return { calls: ghLogText ? ghLogText.trim().split('\n') : [], result };
    }

    it('should dispatch the workflow on the default branch', async () => {
      const { calls, result } = await startPagesBuild('exit 0');
      expect(result.status, result.output).toBe(0);
      expect(calls).toEqual(['workflow run build-pages.yml --repo owner/plugin --ref main']);
      expect(result.output).toContain('Started build-pages.yml on main.');
    });

    it('should pass quietly when the repository has no such workflow', async () => {
      const { result } = await startPagesBuild('echo "HTTP 404: Not Found (https://api.github.com/repos/owner/plugin/actions/workflows/build-pages.yml)" >&2; exit 1');
      expect(result.status, result.output).toBe(0);
      expect(result.output).toContain('The repository has no build-pages.yml workflow');
      expect(result.output).not.toContain('::warning::');
    });

    it('should warn, naming actions: write, when the dispatch is refused', async () => {
      const { result } = await startPagesBuild('echo "HTTP 403: Resource not accessible by integration" >&2; exit 1');
      expect(result.status, result.output).toBe(0);
      expect(result.output).toContain('HTTP 403: Resource not accessible by integration');
      expect(result.output).toContain('::warning::build-pages.yml was not started');
      expect(result.output).toContain('Grant `actions: write`');
    });
  });

  // Each case spawns a dozen git processes, which take seconds on Windows.
  describe('Publish the coverage badge', { timeout: GIT_TIMEOUT_IN_MILLISECONDS }, () => {
    const REPOSITORY = 'owner/plugin';
    const TOKEN = 'token';
    let remote = '';

    async function publishBadge(svg: string): Promise<StepResult> {
      const ci = await readWorkflow('obsidian-plugin-ci.yml');
      const workspace = join(folder, 'workspace');
      await mkdir(join(workspace, 'coverage'), { recursive: true });
      await writeFile(join(workspace, 'coverage', 'coverage-badge.svg'), svg);
      const runnerTemporary = join(folder, 'runner-temp');
      await mkdir(runnerTemporary, { recursive: true });
      return runStep(getRun(ci, 'Publish the coverage badge'), workspace, {
        BRANCH: 'badges',
        GH_TOKEN: TOKEN,
        GIT_CONFIG_GLOBAL: join(folder, 'gitconfig'),
        GIT_CONFIG_NOSYSTEM: '1',
        GITHUB_REPOSITORY: REPOSITORY,
        GITHUB_WORKSPACE: toPosix(workspace),
        RUNNER_TEMP: toPosix(runnerTemporary)
      });
    }

    function git(...$arguments: string[]): string {
      return spawnSync('git', ['--git-dir', remote, ...$arguments], { encoding: 'utf-8' }).stdout.trim();
    }

    beforeEach(async () => {
      remote = join(folder, 'remote.git');
      spawnSync('git', ['init', '-q', '--bare', remote]);
      // The step pushes to github.com; this sends that URL to the local repository instead.
      await writeFile(
        join(folder, 'gitconfig'),
        `[url "${toPosix(remote)}"]\n\tinsteadOf = https://x-access-token:${TOKEN}@github.com/${REPOSITORY}.git\n`
      );
    }, BASH_TIMEOUT_IN_MILLISECONDS);

    it('should create the branch, update it, and leave an unchanged badge alone', async () => {
      const first = await publishBadge('<svg>1</svg>');
      expect(first.status, first.output).toBe(0);
      expect(git('show', 'badges:coverage.svg')).toBe('<svg>1</svg>');

      const second = await publishBadge('<svg>2</svg>');
      expect(second.status, second.output).toBe(0);
      expect(git('show', 'badges:coverage.svg')).toBe('<svg>2</svg>');
      expect(git('log', '--format=%s', 'badges').split('\n')).toEqual([
        'chore: update the coverage badge [skip ci]',
        'chore: update the coverage badge [skip ci]'
      ]);

      const third = await publishBadge('<svg>2</svg>');
      expect(third.status, third.output).toBe(0);
      expect(third.output).toContain('The coverage badge is unchanged.');
      expect(git('rev-list', '--count', 'badges')).toBe('2');
    });

    it('should keep the other files of the branch', async () => {
      const seed = join(folder, 'seed');
      spawnSync('git', ['init', '-q', '-b', 'badges', seed]);
      await writeFile(join(seed, 'other.svg'), '<svg>other</svg>');
      spawnSync('git', ['-C', seed, 'add', '.']);
      spawnSync('git', ['-C', seed, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'seed']);
      spawnSync('git', ['-C', seed, 'push', '-q', remote, 'badges']);

      const result = await publishBadge('<svg>1</svg>');
      expect(result.status, result.output).toBe(0);
      expect(git('ls-tree', '--name-only', 'badges').split('\n')).toEqual(['coverage.svg', 'other.svg']);
    });
  });
});
