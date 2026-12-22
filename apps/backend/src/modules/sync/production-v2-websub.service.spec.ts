import { createHmac } from 'node:crypto';
import { ProductionV2WebSubService, verifyWebSubSignature } from './production-v2-websub.service';
import { SyncController } from './sync.controller';

const channelId = 'UC' + 'a'.repeat(22);
const videoId = 'b'.repeat(11);
const xml = '<feed><entry><yt:videoId>' + videoId + '</yt:videoId><yt:channelId>' + channelId +
  '</yt:channelId><title>Message</title><published>2026-01-01T00:00:00Z</published></entry></feed>';
const sign = (algorithm: string) => algorithm + '=' + createHmac(algorithm, 'secret').update(xml).digest('hex');

describe('production V2 WebSub', () => {
  const oldGeneration = process.env.PRODUCTION_GENERATION;
  const oldSecret = process.env.WEB_SUB_V2_SECRET;
  const prisma = {
    channel: { findFirst: jest.fn(), findMany: jest.fn() },
    $transaction: jest.fn(async fn => fn({ $executeRawUnsafe: execute })),
    $queryRawUnsafe: jest.fn(),
    productionV2WebSubDelivery: { deleteMany: jest.fn(), updateMany: jest.fn() },
  };
  const execute = jest.fn();
  const sync = { isSyncEnabled: jest.fn(), setSyncEnabled: jest.fn(), processQueuedWebSubEntry: jest.fn() };
  const service = new ProductionV2WebSubService(prisma as any, sync as any);
  const config = { get: jest.fn() };
  const controller = new SyncController(sync as any, config as any, service);
  const response = { status: jest.fn().mockReturnThis(), send: jest.fn().mockReturnThis() };

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(async fn => fn({ $executeRawUnsafe: execute }));
    sync.isSyncEnabled.mockReturnValue(true);
    config.get.mockReturnValue('job-secret');
    prisma.channel.findMany.mockResolvedValue([{ id: channelId }]);
    prisma.channel.findFirst.mockResolvedValue({ id: channelId });
    response.status.mockReturnThis();
    response.send.mockReturnThis();
    process.env.PRODUCTION_GENERATION = 'v2';
    process.env.WEB_SUB_V2_SECRET = 'secret';
  });
  afterEach(() => {
    if (oldGeneration === undefined) delete process.env.PRODUCTION_GENERATION;
    else process.env.PRODUCTION_GENERATION = oldGeneration;
    if (oldSecret === undefined) delete process.env.WEB_SUB_V2_SECRET;
    else process.env.WEB_SUB_V2_SECRET = oldSecret;
  });

  it('starts draining immediately after an authenticated delivery is committed', async () => {
    const drain = jest.spyOn(service, 'drain').mockResolvedValue(null);
    try {
      await service.enqueue(xml);
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(drain).toHaveBeenCalledTimes(1);
      expect(execute).toHaveBeenCalled();
    } finally {
      drain.mockRestore();
    }
  });

  it('backs off idle recovery polls and resumes after work', async () => {
    jest.useFakeTimers();
    try {
      const drain = jest.spyOn(service, 'drain').mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0).mockResolvedValueOnce(1);
      await service.pollRecovery();
      jest.advanceTimersByTime(300_000);
      await service.pollRecovery();
      jest.advanceTimersByTime(300_000);
      await service.pollRecovery();
      expect(drain).toHaveBeenCalledTimes(2);
      jest.advanceTimersByTime(600_000);
      await service.pollRecovery();
      expect(drain).toHaveBeenCalledTimes(3);
      drain.mockRestore();
    } finally {
      jest.useRealTimers();
    }
  });

  it('checks complete SHA signatures and rejects altered bodies', () => {
    expect(verifyWebSubSignature(xml, sign('sha1'), 'secret')).toBe(true);
    expect(verifyWebSubSignature(xml, sign('sha256'), 'secret')).toBe(true);
    expect(verifyWebSubSignature(xml + 'x', sign('sha1'), 'secret')).toBe(false);
    expect(verifyWebSubSignature(xml, sign('sha256') + 'f', 'secret')).toBe(false);
    expect(verifyWebSubSignature(xml, undefined, 'secret')).toBe(false);
    expect(verifyWebSubSignature(xml, sign('sha1'), '')).toBe(false);
  });

  it('accepts only active YouTube channel challenges', async () => {
    const topic = 'https://www.youtube.com/xml/feeds/videos.xml?channel_id=' + channelId;
    await expect(service.validChallenge('subscribe', topic)).resolves.toBe(true);
    await expect(service.validChallenge('unsubscribe', topic)).resolves.toBe(true);
    await expect(service.validChallenge('subscribe', topic + '&extra=1')).resolves.toBe(false);
    await expect(service.validChallenge('subscribe', 'https://example.org')).resolves.toBe(false);
    await expect(service.validChallenge('subscribe', 'bad')).resolves.toBe(false);
    await expect(service.validChallenge('invalid', topic)).resolves.toBe(false);
    prisma.channel.findFirst.mockResolvedValue(null);
    await expect(service.validChallenge('subscribe', topic)).resolves.toBe(false);
    sync.isSyncEnabled.mockReturnValue(false);
    await expect(service.validChallenge('subscribe', topic)).resolves.toBe(false);
  });

  it('acknowledges only after the authenticated event is stored', async () => {
    await controller.handleWebSubPush({ headers: { 'x-hub-signature': sign('sha1') } }, xml, response as any);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('ON CONFLICT'), videoId, channelId, 'Message', expect.any(Date));
    expect(response.status).toHaveBeenCalledWith(204);
    await expect(controller.handleWebSubPush({ headers: {} }, xml, response as any)).rejects.toMatchObject({ status: 401 });
    execute.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(controller.handleWebSubPush({ headers: { 'x-hub-signature': sign('sha1') } }, xml, response as any))
      .rejects.toMatchObject({ status: 503 });
    const invalid = '<feed></feed>';
    const signature = 'sha1=' + createHmac('sha1', 'secret').update(invalid).digest('hex');
    await expect(controller.handleWebSubPush({ headers: { 'x-hub-signature': signature } }, invalid, response as any))
      .rejects.toMatchObject({ status: 400 });
  });

  it('ignores unconfigured channels and retries failed deliveries', async () => {
    prisma.channel.findMany.mockResolvedValue([]);
    await service.enqueue(xml);
    expect(execute).not.toHaveBeenCalled();
    prisma.$queryRawUnsafe.mockResolvedValueOnce([{ videoId, channelId, title: 'Message',
      publishedAt: new Date(), revision: 2, attempts: 1 }]).mockResolvedValue([]);
    sync.processQueuedWebSubEntry.mockRejectedValueOnce(new Error('temporary'));
    await service.drain();
    expect(prisma.productionV2WebSubDelivery.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ videoId, revision: 2 }),
      data: { attempts: { increment: 1 }, nextAttemptAt: expect.any(Date) },
    });
    expect(prisma.productionV2WebSubDelivery.deleteMany).not.toHaveBeenCalled();
  });

  it('settles only the claimed revision and releases its lease', async () => {
    prisma.$queryRawUnsafe.mockResolvedValueOnce([{ videoId, channelId, title: 'Message',
      publishedAt: new Date(), revision: 3, attempts: 0 }]).mockResolvedValue([]);
    await service.drain();
    expect(sync.processQueuedWebSubEntry).toHaveBeenCalledWith(expect.objectContaining({ videoId }));
    expect(prisma.productionV2WebSubDelivery.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ videoId, revision: 3 }),
    });
    expect(prisma.productionV2WebSubDelivery.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ videoId }), data: { leaseToken: null, leaseUntil: null },
    });
    process.env.PRODUCTION_GENERATION = 'v1';
    await service.drain();
    expect(sync.processQueuedWebSubEntry).toHaveBeenCalledTimes(1);
  });

  it('protects manual V2 jobs and disables the legacy relay', async () => {
    expect(() => controller.toggleSync(undefined)).toThrow();
    await expect(controller.triggerSync(undefined)).rejects.toMatchObject({ status: 401 });
    await expect(controller.triggerSyncPost(undefined)).rejects.toMatchObject({ status: 401 });
    await expect(controller.triggerChannelSync(channelId)).rejects.toMatchObject({ status: 401 });
    await expect(controller.triggerVideoSync(videoId)).rejects.toMatchObject({ status: 401 });
    await expect(controller.triggerBackfill()).rejects.toMatchObject({ status: 401 });
    await expect(controller.handleRelayedWebSubPush('secret', xml)).rejects.toMatchObject({ status: 404 });
    expect(controller.toggleSync('job-secret', 'true').enabled).toBe(true);
  });
});
