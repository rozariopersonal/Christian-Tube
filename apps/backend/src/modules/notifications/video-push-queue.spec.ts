import { CacheService } from '../cache/cache.service';
import { QueuedVideoPush, VideoPushQueue } from './video-push-queue';

describe('VideoPushQueue', () => {
  const now = 1_000_000;
  const job: QueuedVideoPush = {
    videoId: 'video',
    channelId: 'channel',
    expiresAt: now + 60_000,
    attempt: 0,
    payload: { videoId: 'video' },
    recipients: [{ id: 'device-id', userId: 'owner' }],
  };

  function setup() {
    const evalQueueScript = jest.fn();
    const cache = { getPrefix: () => 'test', evalQueueScript } as unknown as CacheService;
    return { queue: new VideoPushQueue(cache, 'brand'), evalQueueScript };
  }

  it('skips empty and expired jobs and surfaces unexpected Redis replies', async () => {
    const { queue, evalQueueScript } = setup();
    await expect(queue.enqueue([], now)).resolves.toBe(0);
    await expect(queue.enqueue([{ ...job, expiresAt: now }], now)).resolves.toBe(0);
    expect(evalQueueScript).not.toHaveBeenCalled();
    evalQueueScript.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    await expect(queue.enqueue([job], now)).rejects.toThrow('enqueue response');
    await expect(queue.due(now, 10)).rejects.toThrow('due response');
  });

  it('ignores empty claims and removes unparseable jobs under their own lease', async () => {
    const { queue, evalQueueScript } = setup();
    evalQueueScript.mockResolvedValueOnce(null)
      .mockResolvedValueOnce('not JSON')
      .mockResolvedValueOnce(1);
    await expect(queue.claim('video:0', now)).resolves.toBeNull();
    await expect(queue.claim('video:0', now)).resolves.toBeNull();
    const claimLease = evalQueueScript.mock.calls[1][2][2];
    expect(evalQueueScript.mock.calls[2][2]).toEqual(['video:0', claimLease, '', 0, 0]);
  });

  it('puts a compare-and-set lease on both retry and completion', async () => {
    const { queue, evalQueueScript } = setup();
    evalQueueScript.mockResolvedValueOnce(JSON.stringify(job))
      .mockResolvedValueOnce(1).mockResolvedValueOnce(0).mockResolvedValueOnce(null);
    const claim = (await queue.claim('video:0', now))!;
    const retry = { job: { ...job, attempt: 1 }, dueAt: now + 30_000 };
    await expect(queue.settle(claim, now, retry)).resolves.toBe(true);
    expect(evalQueueScript.mock.calls[1][2]).toEqual([
      'video:0', claim.lease, JSON.stringify(retry.job), retry.dueAt, 60_000,
    ]);
    await expect(queue.settle(claim, now)).resolves.toBe(false);
    await expect(queue.settle(claim, now)).rejects.toThrow('settlement response');
  });
});
