import { ProductionCatalogNoticeService } from './production-catalog-notice.service';

describe('ProductionCatalogNoticeService', () => {
  const original = process.env.PROD_V2_MIRROR_NOTICES_ENABLED;
  const pushFlag = process.env.VIDEO_PUSH_NOTIFICATIONS_ENABLED;
  const video = { id: 'v1', channelId: 'c1', publishedAt: new Date() };
  const prisma = {
    $queryRaw: jest.fn(),
    video: { findUnique: jest.fn() },
    productionCatalogNotice: { deleteMany: jest.fn() },
  };
  const push = { notifyNewVideoIfEligible: jest.fn() };
  const service = new ProductionCatalogNoticeService(prisma as any, push as any);

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.PROD_V2_MIRROR_NOTICES_ENABLED = 'true';
    delete process.env.VIDEO_PUSH_NOTIFICATIONS_ENABLED;
    prisma.$queryRaw.mockResolvedValue([{ videoId: 'v1' }]);
    prisma.video.findUnique.mockResolvedValue(video);
    push.notifyNewVideoIfEligible.mockResolvedValue(undefined);
  });
  afterAll(() => {
    if (original === undefined) delete process.env.PROD_V2_MIRROR_NOTICES_ENABLED;
    else process.env.PROD_V2_MIRROR_NOTICES_ENABLED = original;
    if (pushFlag === undefined) delete process.env.VIDEO_PUSH_NOTIFICATIONS_ENABLED;
    else process.env.VIDEO_PUSH_NOTIFICATIONS_ENABLED = pushFlag;
  });
  it('queues a claimed video and removes the notice after success', async () => {
    await service.drain();
    expect(push.notifyNewVideoIfEligible).toHaveBeenCalledWith(video, { requireDurableQueue: true });
    expect(prisma.productionCatalogNotice.deleteMany).toHaveBeenCalledWith({ where: { videoId: 'v1' } });
  });
  it('keeps failed notices for retry', async () => {
    push.notifyNewVideoIfEligible.mockRejectedValue(new Error('queue unavailable'));
    await service.drain();
    expect(prisma.productionCatalogNotice.deleteMany).not.toHaveBeenCalled();
  });
  it('does not poll when disabled', async () => {
    delete process.env.PROD_V2_MIRROR_NOTICES_ENABLED;
    await service.drain();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
