import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { VideoPushService } from './video-push.service';

@Injectable()
export class ProductionCatalogNoticeService {
  private readonly logger = new Logger(ProductionCatalogNoticeService.name);
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly push: VideoPushService) {}

  @Interval(15_000)
  async drain(): Promise<void> {
    if (this.running || process.env.PROD_V2_MIRROR_NOTICES_ENABLED !== 'true' ||
        process.env.VIDEO_PUSH_NOTIFICATIONS_ENABLED === 'false') return;
    this.running = true;
    try {
      const claims = await this.prisma.$queryRaw<Array<{ videoId: string }>>`
        UPDATE "ProductionCatalogNotice" SET "leaseUntil" = CURRENT_TIMESTAMP + interval '2 minutes',
          attempts = attempts + 1
        WHERE "videoId" IN (
          SELECT "videoId" FROM "ProductionCatalogNotice"
          WHERE "leaseUntil" IS NULL OR "leaseUntil" < CURRENT_TIMESTAMP
          ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT 20
        ) RETURNING "videoId"`;
      for (const { videoId } of claims) {
        try {
          const video = await this.prisma.video.findUnique({
            where: { id: videoId },
            select: { id: true, title: true, channelId: true, channelName: true,
              channelThumbnail: true, thumbnail: true, duration: true, publishedAt: true,
              type: true, mediaKind: true },
          });
          if (video) await this.push.notifyNewVideoIfEligible(video, { requireDurableQueue: true });
          await this.prisma.productionCatalogNotice.deleteMany({ where: { videoId } });
        } catch {
          // The lease expires and the durable queue deduplicates uncertain retries.
          this.logger.warn('Catalog notification will be retried');
        }
      }
    } catch {
      this.logger.warn('Catalog notification polling failed');
    } finally {
      this.running = false;
    }
  }
}
