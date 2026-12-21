import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';
import { parseRelayedWebSubEntries } from './websub-relay';

const channelId = 'UC' + 'a'.repeat(22);
const videoId = 'a'.repeat(11);
const secondVideoId = 'b'.repeat(11);
const entry = (id: string) =>
  '<entry><yt:videoId>' + id + '</yt:videoId><yt:channelId>' + channelId +
  '</yt:channelId><title>Upload</title><published>2025-01-01T00:00:00Z</published></entry>';
const xml = '<feed>' + entry(videoId) + '</feed>';

function fixtures() {
  const saved = new Map<string, any>();
  const pending = new Map<string, { videoId: string; channelId: string }>();
  const prisma = {
    channel: { findUnique: jest.fn().mockResolvedValue({ id: channelId, isActive: true }) },
    video: {
      findUnique: jest.fn(async ({ where }) => saved.get(where.id)),
      upsert: jest.fn(async ({ where, create }) => {
        saved.set(where.id, create);
        return create;
      }),
    },
    webSubPushPending: {
      findUnique: jest.fn(async ({ where }) => pending.get(where.videoId)),
      create: jest.fn(async ({ data }) => {
        pending.set(data.videoId, data);
        return data;
      }),
      deleteMany: jest.fn(async ({ where }) => pending.delete(where.videoId)),
    },
    $transaction: jest.fn(async (op) => op(prisma)),
  };
  const youtube = {
    verifyVideosVisibility: jest.fn(async ([id]) =>
      new Map([[id, { status: 'eligible', item: { snippet: { channelId }, contentDetails: { duration: 'PT8M' } } }]])),
    parseIsoDuration: jest.fn().mockReturnValue('8:00'),
    parseIsoDurationSeconds: jest.fn().mockReturnValue(480),
  };
  const push = { notifyNewVideoIfEligible: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn() };
  const sync = new SyncService(config as any, prisma as any, youtube as any, undefined, undefined, push as any);
  const controller = new SyncController(sync, config as any, { isV2: () => false } as any);
  return { controller, sync, prisma, youtube, push, saved, pending };
}

describe('durable WebSub relay', () => {
  let oldSecret: string | undefined;

  beforeEach(() => {
    oldSecret = process.env.WEB_SUB_RELAY_SECRET;
    process.env.WEB_SUB_RELAY_SECRET = 'fixture-only-relay-key';
  });

  afterEach(() => {
    if (oldSecret === undefined) delete process.env.WEB_SUB_RELAY_SECRET;
    else process.env.WEB_SUB_RELAY_SECRET = oldSecret;
  });

  it('fails closed when no secret is configured and rejects incorrect credentials', async () => {
    const { controller, youtube } = fixtures();
    await expect(controller.handleRelayedWebSubPush('invalid', xml)).rejects.toMatchObject({ status: 401 });
    await expect(controller.handleRelayedWebSubPush('wrong-secret-same-size', xml)).rejects.toMatchObject({ status: 401 });
    delete process.env.WEB_SUB_RELAY_SECRET;
    await expect(controller.handleRelayedWebSubPush(undefined, xml)).rejects.toMatchObject({ status: 404 });
    expect(youtube.verifyVideosVisibility).not.toHaveBeenCalled();
  });

  it('rejects non-XML bodies, declarations and incomplete entries', async () => {
    const { controller } = fixtures();
    const secret = process.env.WEB_SUB_RELAY_SECRET;
    await expect(controller.handleRelayedWebSubPush(secret, {})).rejects.toMatchObject({ status: 400 });
    await expect(controller.handleRelayedWebSubPush(secret, '<!DOCTYPE foo>' + xml)).rejects.toMatchObject({ status: 400 });
    await expect(controller.handleRelayedWebSubPush(secret, '<feed><entry></entry></feed>')).rejects.toMatchObject({ status: 400 });
  });

  it('preserves a pending push after failure and settles a successful replay without another push', async () => {
    const { controller, prisma, push, saved, pending } = fixtures();
    const secret = process.env.WEB_SUB_RELAY_SECRET;
    push.notifyNewVideoIfEligible.mockRejectedValueOnce(new Error('Redis unavailable'));
    await expect(controller.handleRelayedWebSubPush(secret, xml)).rejects.toMatchObject({ status: 503 });
    expect(saved.has(videoId)).toBe(true);
    expect(pending.has(videoId)).toBe(true);
    expect(prisma.webSubPushPending.deleteMany).not.toHaveBeenCalled();
    await expect(controller.handleRelayedWebSubPush(secret, xml)).resolves.toEqual({ accepted: true });
    expect(push.notifyNewVideoIfEligible).toHaveBeenLastCalledWith(expect.objectContaining({ id: videoId }), { requireDurableQueue: true });
    expect(pending.has(videoId)).toBe(false);
    await expect(controller.handleRelayedWebSubPush(secret, xml)).resolves.toEqual({ accepted: true });
    expect(push.notifyNewVideoIfEligible).toHaveBeenCalledTimes(2);
    expect(prisma.$transaction).toHaveBeenCalledTimes(3);
  });

  it('processes every entry and does not requeue the earlier success after a partial batch failure', async () => {
    const { controller, push, saved, pending } = fixtures();
    const secret = process.env.WEB_SUB_RELAY_SECRET;
    const multi = '<feed>' + entry(videoId) + entry(secondVideoId) + '</feed>';
    expect(parseRelayedWebSubEntries(multi).map((x) => x.videoId)).toEqual([videoId, secondVideoId]);
    push.notifyNewVideoIfEligible.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Redis unavailable'));
    await expect(controller.handleRelayedWebSubPush(secret, multi)).rejects.toMatchObject({ status: 503 });
    expect(pending.has(videoId)).toBe(false);
    expect(pending.has(secondVideoId)).toBe(true);
    await expect(controller.handleRelayedWebSubPush(secret, multi)).resolves.toEqual({ accepted: true });
    expect([...saved.keys()]).toEqual([videoId, secondVideoId]);
    expect(push.notifyNewVideoIfEligible.mock.calls.map(([v]) => v.id)).toEqual([videoId, secondVideoId, secondVideoId]);
  });

  it('does not accept transient visibility failures or write a video for a channel mismatch', async () => {
    const { controller, youtube, prisma } = fixtures();
    const secret = process.env.WEB_SUB_RELAY_SECRET;
    youtube.verifyVideosVisibility.mockResolvedValueOnce(new Map([[videoId, { status: 'unavailable' } as any]]));
    await expect(controller.handleRelayedWebSubPush(secret, xml)).rejects.toMatchObject({ status: 503 });
    youtube.verifyVideosVisibility.mockResolvedValueOnce(new Map([[videoId, { status: 'eligible', item: { snippet: { channelId: 'other' }, contentDetails: { duration: 'PT1M' } } }]]));
    await expect(controller.handleRelayedWebSubPush(secret, xml)).resolves.toEqual({ accepted: true });
    expect(prisma.video.upsert).not.toHaveBeenCalled();
  });
});
