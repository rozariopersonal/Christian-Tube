import { dispatchStagingTick, stagingTaskId, stagingTasksAt } from './staging-task-clock';

const step = 300000;
const monday = Date.parse('2026-12-21T00:00:00Z');
const env = { STAGING_CHANNEL: 'alpha', STAGING_TASK_WORKER_URL: 'https://ct-alpha-worker-example.a.run.app' };

function response(status: number, data: unknown = {}) {
  return { ok: status >= 200 && status < 300, status, json: async () => data } as Response;
}

describe('staging task clock', () => {
  it('selects the daily and weekly tasks in UTC', () => {
    expect(stagingTasksAt(monday)).toEqual(['poll', 'websub-renew', 'analytics']);
    expect(stagingTasksAt(monday + 3 * 3600000)).toEqual(['poll', 'cleanup']);
    expect(stagingTasksAt(monday + 6.5 * 3600000)).toEqual(['poll', 'youtube-sync']);
    expect(stagingTasksAt(monday + step)).toEqual(['poll']);
    expect(() => stagingTasksAt(monday + 1)).toThrow();
    expect(stagingTaskId('alpha', 'poll', monday)).toBe(stagingTaskId('alpha', 'poll', monday));
    expect(stagingTaskId('alpha', 'poll', monday)).not.toBe(stagingTaskId('beta', 'poll', monday));
  });

  it('enqueues due work and a future tick with authenticated, stable task names', async () => {
    const fetcher = jest.fn().mockResolvedValueOnce(response(200, { access_token: 'test' }))
      .mockResolvedValueOnce(response(409)).mockResolvedValue(response(200));
    await dispatchStagingTick({ slot: monday }, env, fetcher as any, monday + 1000);
    expect(fetcher).toHaveBeenCalledTimes(5);
    const requests = fetcher.mock.calls.slice(1).map(([, options]) => JSON.parse(options.body).task);
    expect(requests.map(r => r.httpRequest.url.split('/').at(-1))).toEqual(['poll', 'websub-renew', 'analytics', 'tick']);
    expect(requests[3].scheduleTime).toBe(new Date(monday + step).toISOString());
    expect(requests[3].httpRequest.oidcToken.audience).toBe(env.STAGING_TASK_WORKER_URL);
    expect(JSON.parse(Buffer.from(requests[3].httpRequest.body, 'base64').toString())).toEqual({ slot: monday + step });
  });

  it('moves delayed ticks forward and reports enqueue failures', async () => {
    const fetcher = jest.fn().mockResolvedValueOnce(response(200, { access_token: 'test' }))
      .mockResolvedValue(response(200));
    await dispatchStagingTick({ slot: monday + step }, env, fetcher as any, monday + 4 * step + 1);
    const last = JSON.parse(fetcher.mock.calls.at(-1)![1].body).task;
    expect(last.scheduleTime).toBe(new Date(monday + 5 * step).toISOString());
    const failed = jest.fn().mockResolvedValueOnce(response(200, { access_token: 'test' })).mockResolvedValue(response(500));
    await expect(dispatchStagingTick({ slot: monday }, env, failed as any, monday)).rejects.toThrow('enqueue failed');
  });

  it('rejects invalid configuration, slots and credentials before enqueueing', async () => {
    const fetcher = jest.fn();
    await expect(dispatchStagingTick({ slot: monday }, {}, fetcher as any, monday)).rejects.toThrow('configured');
    await expect(dispatchStagingTick({ slot: monday }, { ...env, STAGING_TASK_WORKER_URL: 'https://evil.example' },
      fetcher as any, monday)).rejects.toThrow('origin');
    await expect(dispatchStagingTick({ slot: monday + 1 }, env, fetcher as any, monday)).rejects.toThrow('slot');
    await expect(dispatchStagingTick({ slot: monday + 2 * step }, env, fetcher as any, monday)).rejects.toThrow('slot');
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockResolvedValueOnce(response(500));
    await expect(dispatchStagingTick({ slot: monday }, env, fetcher as any, monday)).rejects.toThrow('credentials');
    fetcher.mockResolvedValueOnce(response(200));
    await expect(dispatchStagingTick({ slot: monday }, env, fetcher as any, monday)).rejects.toThrow('credentials');
  });
});
