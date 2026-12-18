import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { AdminGuard } from '../../guards/admin.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AdminAnalyticsController } from './admin-analytics.controller';
import { AdminAnalyticsService } from './admin-analytics.service';
import { AdminUsageTrendsService } from './admin-usage-trends.service';
import { AnalyticsRollupService } from './analytics-rollup.service';
import {
  AdminActivityGridQueryDto,
  AdminAnalyticsQueryDto,
  AdminRollupBodyDto,
  AdminUsageTrendsQueryDto,
} from './dto/admin-analytics.dto';

function createMockPrisma(): PrismaService {
  return {
    analyticsEvent: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    discoveryNudgeEvent: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  } as unknown as PrismaService;
}

describe('AdminAnalyticsController & Usage Trends DTOs', () => {
  let adminAnalyticsService: AdminAnalyticsService;
  let usageTrendsService: AdminUsageTrendsService;
  let rollupService: { runRollup: jest.Mock };
  let controller: AdminAnalyticsController;

  beforeEach(() => {
    const prisma = createMockPrisma();
    adminAnalyticsService = new AdminAnalyticsService(prisma);
    usageTrendsService = new AdminUsageTrendsService(prisma);
    rollupService = {
      runRollup: jest.fn().mockResolvedValue({ daysProcessed: 7, rowsUpserted: 3 }),
    };
    controller = new AdminAnalyticsController(
      adminAnalyticsService,
      rollupService as unknown as AnalyticsRollupService,
      usageTrendsService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('protects controller with AdminGuard', () => {
    const guards = Reflect.getMetadata('__guards__', AdminAnalyticsController);
    expect(guards).toContain(AdminGuard);
  });

  it('delegates getUsageTrends with defaults and explicit parameters', async () => {
    const spy = jest.spyOn(usageTrendsService, 'getUsageTrends');

    const defaultRes = await controller.getUsageTrends({});
    expect(spy).toHaveBeenCalledWith(30, 'android', 0, 'ops');
    expect(defaultRes.days).toBe(30);
    expect(defaultRes.tzOffsetMinutes).toBe(0);
    expect(defaultRes.timeBasis).toBe('ops');

    await controller.getUsageTrends({
      days: 14,
      platform: 'android',
      tzOffsetMinutes: 330,
      timeBasis: 'user_local',
    });
    expect(spy).toHaveBeenCalledWith(14, 'android', 330, 'user_local');
  });

  it('delegates upgraded getActivityGrid with tzOffsetMinutes, timeBasis, and featureKey', async () => {
    const spy = jest.spyOn(adminAnalyticsService, 'getActivityGrid');

    await controller.getActivityGrid({});
    expect(spy).toHaveBeenCalledWith(30, 'android', 0, 'ops', undefined);

    await controller.getActivityGrid({
      days: 7,
      platform: 'android',
      tzOffsetMinutes: -300,
      timeBasis: 'user_local',
      featureKey: 'bible_reader',
    });
    expect(spy).toHaveBeenCalledWith(7, 'android', -300, 'user_local', 'bible_reader');
  });

  it('delegates heatmap, settings, hidden-gems, ai-search-quality, and rollup', async () => {
    const heatmapSpy = jest.spyOn(adminAnalyticsService, 'getHeatmap');
    const settingsSpy = jest.spyOn(adminAnalyticsService, 'getSettingsHeatmap');
    const gemsSpy = jest.spyOn(adminAnalyticsService, 'getHiddenGems');
    const aiSpy = jest.spyOn(adminAnalyticsService, 'getAiSearchQuality');

    await controller.getHeatmap({});
    expect(heatmapSpy).toHaveBeenCalledWith(30, 'android');

    await controller.getSettings({ days: 7, platform: 'android' });
    expect(settingsSpy).toHaveBeenCalledWith(7, 'android');

    await controller.getHiddenGems({});
    expect(gemsSpy).toHaveBeenCalledWith(30, 'android');

    await controller.getAiSearchQuality({});
    expect(aiSpy).toHaveBeenCalledWith(30, 'android');

    await controller.triggerRollup({ days: 14 });
    expect(rollupService.runRollup).toHaveBeenCalledWith(14);
  });

  it('validates AdminUsageTrendsQueryDto and AdminActivityGridQueryDto constraints', async () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });

    const validTrends = await pipe.transform(
      {
        days: '30',
        platform: 'android',
        tzOffsetMinutes: '330',
        timeBasis: 'user_local',
      },
      { type: 'query', metatype: AdminUsageTrendsQueryDto },
    );
    expect(validTrends).toEqual({
      days: 30,
      platform: 'android',
      tzOffsetMinutes: 330,
      timeBasis: 'user_local',
    });

    const minOffsetTrends = await pipe.transform(
      { tzOffsetMinutes: '-720', timeBasis: 'ops' },
      { type: 'query', metatype: AdminUsageTrendsQueryDto },
    );
    expect(minOffsetTrends).toEqual({
      days: 30,
      platform: 'android',
      tzOffsetMinutes: -720,
      timeBasis: 'ops',
    });

    const maxOffsetTrends = await pipe.transform(
      { tzOffsetMinutes: '840' },
      { type: 'query', metatype: AdminUsageTrendsQueryDto },
    );
    expect(maxOffsetTrends.tzOffsetMinutes).toBe(840);

    await expect(
      pipe.transform(
        { tzOffsetMinutes: '-721' },
        { type: 'query', metatype: AdminUsageTrendsQueryDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        { tzOffsetMinutes: '841' },
        { type: 'query', metatype: AdminUsageTrendsQueryDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        { tzOffsetMinutes: '12.5' },
        { type: 'query', metatype: AdminUsageTrendsQueryDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        { timeBasis: 'invalid_basis' },
        { type: 'query', metatype: AdminUsageTrendsQueryDto },
      ),
    ).rejects.toThrow(BadRequestException);

    const validGrid = await pipe.transform(
      {
        days: '14',
        platform: 'android',
        tzOffsetMinutes: '-300',
        timeBasis: 'ops',
        featureKey: 'shorts',
      },
      { type: 'query', metatype: AdminActivityGridQueryDto },
    );
    expect(validGrid).toEqual({
      days: 14,
      platform: 'android',
      tzOffsetMinutes: -300,
      timeBasis: 'ops',
      featureKey: 'shorts',
    });

    await expect(
      pipe.transform(
        { featureKey: 'a'.repeat(65) },
        { type: 'query', metatype: AdminActivityGridQueryDto },
      ),
    ).rejects.toThrow(BadRequestException);

    const base = await pipe.transform(
      {},
      { type: 'query', metatype: AdminAnalyticsQueryDto },
    );
    expect(base).toEqual({ days: 30, platform: 'android' });

    const rollup = await pipe.transform(
      {},
      { type: 'body', metatype: AdminRollupBodyDto },
    );
    expect(rollup).toEqual({ days: 7 });
  });
});
