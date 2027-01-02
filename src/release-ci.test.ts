import { exec } from '@mnaoumov/typescript-dev-toolkit/exec';
import { syncGitHubRepoDescription } from '@mnaoumov/typescript-dev-toolkit/github-repo-description';
import { getToolingProblems } from '@mnaoumov/typescript-dev-toolkit/release-preflight';
import { closeReleasedIssues } from '@mnaoumov/typescript-dev-toolkit/released-issues';
import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import process from 'node:process';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import {
  releaseOnCi,
  ReleaseOnCiExitCode
} from './release-ci.ts';

const preflight = vi.hoisted(() => ({ isToolingCheckMissing: false }));

vi.mock('@mnaoumov/typescript-dev-toolkit/exec', () => ({ exec: vi.fn() }));
vi.mock('@mnaoumov/typescript-dev-toolkit/release-preflight', () => {
  const getToolingProblemsMock = vi.fn();
  return {
    get getToolingProblems(): unknown {
      return preflight.isToolingCheckMissing ? undefined : getToolingProblemsMock;
    }
  };
});
vi.mock('@mnaoumov/typescript-dev-toolkit/released-issues', () => ({ closeReleasedIssues: vi.fn() }));
vi.mock('@mnaoumov/typescript-dev-toolkit/github-repo-description', () => ({ syncGitHubRepoDescription: vi.fn() }));
vi.mock('@mnaoumov/typescript-lib/async', () => ({ sleep: vi.fn(() => noopAsync()) }));

// `exec` is overloaded and `vi.mocked` types its last overload, the detailed one; the module calls the string one.
const execMock = vi.mocked(castTo<(command: string[], options: object) => Promise<string>>(exec));
const closeMock = vi.mocked(closeReleasedIssues);
const syncMock = vi.mocked(syncGitHubRepoDescription);
const toolingProblemsMock = vi.mocked(getToolingProblems);

const RUN_URL = 'https://github.com/o/r/actions/runs/12';

interface FakeGitHub {
  readonly dispatchError?: Error;
  readonly fetchError?: Error;
  readonly manifest?: Error | string;
  readonly runLists: (Error | number[])[];
  readonly runViews: (Error | object)[];
  readonly tagLists: (Error | string[])[];
}

function fakeGitHub(fake: FakeGitHub): string[][] {
  const calls: string[][] = [];
  execMock.mockImplementation((command) => {
    calls.push(command);
    const key = command.slice(0, 3).join(' ');
    let result: Error | string;
    if (command[1] === 'show') {
      result = fake.manifest ?? '{ "description": "Renames notes." }';
      return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
    }
    switch (key) {
      case 'gh run list': {
        const ids = next(fake.runLists);
        result = ids instanceof Error ? ids : JSON.stringify(ids.map((databaseId) => ({ databaseId })));

        break;
      }
      case 'gh run view': {
        const runView = next(fake.runViews);
        result = runView instanceof Error ? runView : String(JSON.stringify(runView));

        break;
      }
      case 'gh workflow run': {
        result = fake.dispatchError ?? '';

        break;
      }
      case 'git ls-remote --tags': {
        const tags = next(fake.tagLists);
        result = tags instanceof Error ? tags : tagLines(tags);

        break;
      }
      default: {
        result = fake.fetchError ?? '';
      }
    }
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  });
  return calls;
}

function job(name: string, status: string, conclusion: null | string = null): object {
  return { conclusion, name, status };
}

function next<T>(list: T[]): T {
  const value = list.length > 1 ? list.shift() : list[0];
  if (value === undefined) {
    throw new Error('Fake exhausted.');
  }
  return value;
}

function tagLines(tags: string[]): string {
  return tags.map((tag) => `${'a'.repeat(40)}\trefs/tags/${tag}`).join('\n');
}

function view(status: string, conclusion: null | string, jobs: object[]): object {
  return { conclusion, jobs, status, url: RUN_URL };
}

describe('releaseOnCi', () => {
  let lines: string[];
  function log(line: string): void {
    lines.push(line);
  }

  beforeEach(() => {
    lines = [];
    execMock.mockReset();
    closeMock.mockReset();
    closeMock.mockResolvedValue([]);
    syncMock.mockReset();
    preflight.isToolingCheckMissing = false;
    toolingProblemsMock.mockReset();
    toolingProblemsMock.mockResolvedValue([]);
  });

  it.each([false, true])('should refuse outdated toolkits before it starts anything (dry run: %s)', async (isDryRun) => {
    const calls = fakeGitHub({ runLists: [[], [5]], runViews: [view('completed', 'success', [])], tagLists: [[], ['1.0.1']] });
    toolingProblemsMock.mockResolvedValue([
      { fix: 'run `npm ci`.', problem: 'The lock differs.' },
      { fix: 'update it.', problem: 'A toolkit is outdated.' }
    ]);

    const result = await releaseOnCi({ bump: 'patch', isDryRun, log });

    expect(result).toEqual({
      exitCode: ReleaseOnCiExitCode.RunUnreadable,
      failedJobs: [],
      message: 'Did not start release.yml: the release preflight would refuse the installed toolkits.\n'
        + '1. The lock differs. Fix: run `npm ci`.\n'
        + '2. A toolkit is outdated. Fix: update it.'
    });
    expect(calls).toEqual([]);
  });

  it('should exit 2 before it starts anything when the toolkits cannot be checked', async () => {
    const calls = fakeGitHub({ runLists: [[]], runViews: [], tagLists: [[]] });
    toolingProblemsMock.mockRejectedValue(new Error('no package.json'));

    const result = await releaseOnCi({ bump: 'patch', log });

    expect(result.exitCode).toBe(ReleaseOnCiExitCode.RunUnreadable);
    expect(result.message).toBe('Could not check the installed toolkits: no package.json');
    expect(calls).toEqual([]);
  });

  it('should release, saying so, when the installed toolkit has no such check', async () => {
    preflight.isToolingCheckMissing = true;
    fakeGitHub({ runLists: [[], [5]], runViews: [view('completed', 'success', [])], tagLists: [[], ['1.0.1']] });

    const result = await releaseOnCi({ bump: 'patch', log });

    expect(result.tag).toBe('1.0.1');
    expect(lines[0]).toBe('The installed @mnaoumov/typescript-dev-toolkit cannot check the toolkits before the release, so only the run checks them.');
  });

  it('should dispatch, follow the new run, and close the issues of the new tag', async () => {
    const calls = fakeGitHub({
      runLists: [[10, 11], [10, 11], [10, 11, 13, 12]],
      runViews: [
        view('queued', null, [job('gate', 'queued')]),
        view('in_progress', null, [job('gate', 'completed', 'success'), job('prepare', 'in_progress')]),
        view('in_progress', null, [job('gate', 'completed', 'success'), job('prepare', 'in_progress')]),
        view('completed', 'success', [job('gate', 'completed', 'success'), job('prepare', 'completed', 'success')])
      ],
      tagLists: [['1.0.0'], ['1.0.0', '1.1.0']]
    });

    const result = await releaseOnCi({ bump: 'minor', log, ref: 'main' });

    expect(result).toEqual({ exitCode: ReleaseOnCiExitCode.Published, failedJobs: [], message: `Released 1.1.0. ${RUN_URL}`, runUrl: RUN_URL, tag: '1.1.0' });
    expect(calls).toContainEqual(['gh', 'workflow', 'run', 'release.yml', '-f', 'bump=minor', '--ref', 'main']);
    expect(calls).toContainEqual(['gh', 'run', 'view', '12', '--json', 'status,conclusion,jobs,url']);
    expect(calls).toContainEqual(['git', 'fetch', 'origin', 'refs/tags/1.1.0:refs/tags/1.1.0']);
    expect(calls.find((call) => call[2] === 'list')).toContain('--branch');
    expect(closeMock).toHaveBeenCalledWith({ newVersion: '1.1.0' });
    expect(calls).toContainEqual(['git', 'show', '1.1.0:manifest.json']);
    expect(syncMock).toHaveBeenCalledWith({ description: 'Renames notes.', log });
    expect(lines).toEqual([
      'Started release.yml with bump=minor.',
      `Following ${RUN_URL}`,
      '  gate: queued',
      '  gate: completed/success',
      '  prepare: in_progress',
      '  prepare: completed/success'
    ]);
  });

  it('should write to stdout by default and report issues it could not process', async () => {
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    fakeGitHub({
      runLists: [[], [5]],
      runViews: [view('completed', 'success', [])],
      tagLists: [[], ['2.0.0']]
    });
    closeMock.mockResolvedValue([3, 4]);

    const result = await releaseOnCi({ bump: 'major' });

    expect(result.exitCode).toBe(ReleaseOnCiExitCode.Published);
    expect(process.stdout.write).toHaveBeenCalledWith('Could not process issue(s) #3, #4: close them by hand.\n');
    vi.mocked(process.stdout.write).mockRestore();
  });

  it('should still report a published release when closing the issues throws', async () => {
    fakeGitHub({ fetchError: new Error('no network'), runLists: [[], [5]], runViews: [view('completed', 'success', [])], tagLists: [[], ['2.0.0']] });

    const result = await releaseOnCi({ bump: 'major', log });

    expect(result.exitCode).toBe(ReleaseOnCiExitCode.Published);
    expect(lines).toContain('Released 2.0.0, but the issues it carries were not closed: no network');
  });

  it('should warn and still report a published release when the tag\'s manifest.json cannot be read', async () => {
    fakeGitHub({ manifest: new Error('bad object'), runLists: [[], [5]], runViews: [view('completed', 'success', [])], tagLists: [[], ['2.0.0']] });

    const result = await releaseOnCi({ bump: 'major', log });

    expect(result.exitCode).toBe(ReleaseOnCiExitCode.Published);
    expect(lines).toContain('Released 2.0.0, but its manifest.json could not be read, so the GitHub description was not checked: bad object');
    expect(syncMock).not.toHaveBeenCalled();
  });

  it('should not touch the GitHub description when the manifest has none', async () => {
    fakeGitHub({ manifest: '{}', runLists: [[], [5]], runViews: [view('completed', 'success', [])], tagLists: [[], ['2.0.0']] });

    await releaseOnCi({ bump: 'major', log });

    expect(syncMock).not.toHaveBeenCalled();
  });

  it('should run a dry run without reading tags or closing issues', async () => {
    const calls = fakeGitHub({ runLists: [[], [5]], runViews: [view('completed', 'success', [])], tagLists: [new Error('unused')] });

    const result = await releaseOnCi({ bump: 'patch', isDryRun: true, log, workflow: 'cut.yml' });

    expect(result).toEqual({
      exitCode: ReleaseOnCiExitCode.Published,
      failedJobs: [],
      message: `The dry run is green; nothing was published. ${RUN_URL}`,
      runUrl: RUN_URL
    });
    expect(calls).toContainEqual(['gh', 'workflow', 'run', 'cut.yml', '-f', 'bump=patch', '-f', 'dry-run=true']);
    expect(calls.some((call) => call[1] === 'ls-remote')).toBe(false);
    expect(closeMock).not.toHaveBeenCalled();
    expect(lines[0]).toBe('Started cut.yml with bump=patch (dry run).');
  });

  it('should name the failed jobs of a red run', async () => {
    fakeGitHub({
      runLists: [[], [5]],
      runViews: [view('completed', 'failure', [job('gate', 'completed', 'failure'), job('prepare', 'completed', 'skipped'), job('build', 'queued')])],
      tagLists: [[]]
    });

    const result = await releaseOnCi({ bump: 'patch', log });

    expect(result).toEqual({
      exitCode: ReleaseOnCiExitCode.RunFailed,
      failedJobs: ['gate'],
      message: `The release run is red, failed job(s): gate. ${RUN_URL}`,
      runUrl: RUN_URL
    });
  });

  it('should name the conclusion of a red run with no failed job', async () => {
    fakeGitHub({ runLists: [[], [5]], runViews: [view('completed', null, [])], tagLists: [[]] });

    const result = await releaseOnCi({ bump: 'patch', log });

    expect(result.exitCode).toBe(ReleaseOnCiExitCode.RunFailed);
    expect(result.message).toBe(`The release run is red, conclusion unknown. ${RUN_URL}`);
  });

  it('should tolerate a passing read failure', async () => {
    fakeGitHub({ runLists: [[], [5]], runViews: [new Error('blip'), view('completed', 'success', [])], tagLists: [[], ['1.0.1']] });

    const result = await releaseOnCi({ bump: 'patch', log });

    expect(result.tag).toBe('1.0.1');
  });

  it.each([
    ['the state before the release cannot be read', { runLists: [new Error('gh down')], runViews: [], tagLists: [[]] }, 'Could not read the state before the release: gh down'],
    ['the dispatch fails', { dispatchError: new Error('no workflow'), runLists: [[]], runViews: [], tagLists: [[]] }, 'Could not start release.yml: no workflow'],
    ['the run list fails after the dispatch', { runLists: [[], new Error('gh down')], runViews: [], tagLists: [[]] }, 'Could not list the runs of release.yml: gh down'],
    ['the run never appears', { runLists: [[]], runViews: [], tagLists: [[]] }, 'The run of release.yml did not appear within 20 ms.'],
    ['no new tag appears', { runLists: [[], [5]], runViews: [view('completed', 'success', [])], tagLists: [['1.0.0']] }, 'The run is green, but no new tag appeared on origin, so no issue was closed.'],
    [
      'several new tags appear',
      { runLists: [[], [5]], runViews: [view('completed', 'success', [])], tagLists: [[], ['1.0.0', '1.0.1']] },
      'The run is green, but several new tags (1.0.0, 1.0.1) appeared on origin, so no issue was closed.'
    ],
    [
      'the tags cannot be read after the run',
      { runLists: [[], [5]], runViews: [view('completed', 'success', [])], tagLists: [[], new Error('offline')] },
      'The run is green, but the tags on origin could not be read: offline'
    ]
  ])('should exit 2 when %s', async (_name, fake: FakeGitHub, message) => {
    fakeGitHub(fake);

    const result = await releaseOnCi({ bump: 'patch', findRunTimeoutInMilliseconds: 20, log, pollIntervalInMilliseconds: 10 });

    expect(result.exitCode).toBe(ReleaseOnCiExitCode.RunUnreadable);
    expect(result.message).toBe(message);
  });

  it('should exit 2 when the run cannot be read three times in a row, with or without a URL', async () => {
    fakeGitHub({ runLists: [[], [5]], runViews: [new Error('gone')], tagLists: [[]] });
    const unseen = await releaseOnCi({ bump: 'patch', log });
    expect(unseen).toEqual({ exitCode: ReleaseOnCiExitCode.RunUnreadable, failedJobs: [], message: 'Could not read run 5: gone' });

    fakeGitHub({ runLists: [[], [5]], runViews: [view('queued', null, []), new Error('gone')], tagLists: [[]] });
    const seen = await releaseOnCi({ bump: 'patch', log });
    expect(seen.exitCode).toBe(ReleaseOnCiExitCode.RunUnreadable);
    expect(seen.runUrl).toBe(RUN_URL);
  });

  it('should report a thrown non-error as text', async () => {
    execMock.mockRejectedValue('plain');

    const result = await releaseOnCi({ bump: 'patch', log });

    expect(result.message).toBe('Could not read the state before the release: plain');
  });
});

describe('releaseOnCi with a malformed run', () => {
  it('should rethrow an error that is not a stop', async () => {
    toolingProblemsMock.mockResolvedValue([]);
    fakeGitHub({ runLists: [[], [5]], runViews: [{ status: 'completed', url: RUN_URL }], tagLists: [[]] });

    await expect(releaseOnCi({ bump: 'patch', log: vi.fn() })).rejects.toThrow(TypeError);
  });
});
