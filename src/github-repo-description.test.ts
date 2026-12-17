import { exec } from '@mnaoumov/typescript-dev-toolkit/exec';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import process from 'node:process';
import {
  afterEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { syncGitHubRepoDescription } from './github-repo-description.ts';

vi.mock('@mnaoumov/typescript-dev-toolkit/exec', () => ({ exec: vi.fn() }));

// `exec` is overloaded and `vi.mocked` types its last overload, the detailed one; the module calls the string one.
const execMock = vi.mocked(castTo<(command: string[], options: object) => Promise<string>>(exec));

afterEach(() => {
  vi.resetAllMocks();
});

describe('syncGitHubRepoDescription', () => {
  it('should leave an equal description alone', async () => {
    execMock.mockResolvedValueOnce('Renames notes.\n');
    const log = vi.fn();
    expect(await syncGitHubRepoDescription({ description: ' Renames notes. ', log })).toBe('unchanged');
    expect(execMock).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });

  it('should set a different description', async () => {
    execMock.mockResolvedValueOnce('Old text.\n').mockResolvedValueOnce('');
    const log = vi.fn();
    expect(await syncGitHubRepoDescription({ description: 'Renames notes.', log })).toBe('updated');
    expect(execMock).toHaveBeenLastCalledWith(['gh', 'repo', 'edit', '--description', 'Renames notes.'], expect.any(Object));
    expect(log).toHaveBeenCalledWith('Set the GitHub repository description to "Renames notes.".');
  });

  it('should warn with the fix line, never throw, when gh fails', async () => {
    execMock.mockRejectedValueOnce(new Error('HTTP 403'));
    const log = vi.fn();
    expect(await syncGitHubRepoDescription({ description: 'Renames notes.', log })).toBe('failed');
    expect(log).toHaveBeenCalledWith('Could not set the GitHub repository description: HTTP 403. Set it with: gh repo edit --description "Renames notes."');
  });

  it('should report a non-Error failure and write to stderr by default', async () => {
    execMock.mockRejectedValueOnce('offline');
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    expect(await syncGitHubRepoDescription({ description: 'Renames notes.' })).toBe('failed');
    expect(process.stderr.write).toHaveBeenCalledWith('Could not set the GitHub repository description: offline. Set it with: gh repo edit --description "Renames notes."\n');
    vi.mocked(process.stderr.write).mockRestore();
  });
});
