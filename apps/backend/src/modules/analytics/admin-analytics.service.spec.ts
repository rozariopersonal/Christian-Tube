import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { AdminGuard } from '../../guards/admin.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AdminAnalyticsController } from './admin-analytics.controller';
import { AdminAnalyticsService } from './admin-analytics.service';
import { AnalyticsRollupService } from './analytics-rollup.service';
import { AdminAnalyticsQueryDto, AdminRollupBodyDto } from './dto/admin-analytics.dto';

interface MockPrisma {
  analyticsEvent: {
    findMany: jest.Mock;
  };
  discoveryNudgeEvent: {
    findMany: jest.Mock;
  };
}

function createMockPrisma(): MockPrisma {
  return {
    analyticsEvent: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    discoveryNudgeEvent: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

describe('AdminAnalyticsService & AdminAnalyticsController', () => {
  let mockPrisma: MockPrisma;
  let service: AdminAnalyticsService;
  let rollupService: { runRollup: jest.Mock };
  let controller: AdminAnalyticsController;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma = createMockPrisma();
    service = new AdminAnalyticsService(mockPrisma as unknown as PrismaService);
    rollupService = {
      runRollup: jest.fn().mockResolvedValue({ daysProcessed: 7, rowsUpserted: 12 }),
    };
    controller = new AdminAnalyticsController(
      service,
      rollupService as unknown as AnalyticsRollupService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('getHeatmap & getHiddenGems', () => {
    it('computes adoptionPct, repeat7dPct, dwell, trendDeltaPct, and ranks sermon_rag as a Hidden Gem', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      const events: Array<{
        actorId: string;
        eventType: string;
        featureKey: string;
        durationMs: number;
        createdAt: Date;
      }> = [];

      // 9 actors on video_feed (1 day each, 10s dwell)
      for (let i = 1; i <= 9; i += 1) {
        events.push({
          actorId: `u:actor-${i}`,
          eventType: 'screen_view',
          featureKey: 'video_feed',
          durationMs: 10_000,
          createdAt: new Date('2026-12-14T10:00:00.000Z'),
        });
      }

      // Actor 10 (plus actor 1) on sermon_rag across 3 distinct UTC days with 180s dwell
      // => 10 distinct total actors overall: 9/10 on video_feed (90%), 2/10 on sermon_rag (20%)
      for (const actorId of ['u:actor-1', 'u:actor-10']) {
        for (const iso of [
          '2026-12-12T08:00:00.000Z',
          '2026-12-13T08:00:00.000Z',
          '2026-12-14T08:00:00.000Z',
        ]) {
          events.push({
            actorId,
            eventType: 'screen_view',
            featureKey: 'sermon_rag',
            durationMs: 180_000,
            createdAt: new Date(iso),
          });
        }
      }

      // Previous window event for video_feed (3 events -> 9 vs 3 => +200%)
      for (let i = 0; i < 3; i += 1) {
        events.push({
          actorId: `u:prev-${i}`,
          eventType: 'feature_action',
          featureKey: 'video_feed',
          durationMs: 0,
          createdAt: new Date('2026-11-05T10:00:00.000Z'),
        });
      }

      mockPrisma.analyticsEvent.findMany.mockResolvedValue(events);

      const heatmap = await service.getHeatmap(30, 'all');

      expect(heatmap.totalActiveActors).toBe(10);
      expect(heatmap.totalEvents).toBe(15);
      expect(heatmap.nudgeSummary).toEqual({
        totalShown: 0,
        totalClicked: 0,
        totalDismissed: 0,
        totalConverted: 0,
        ctrPct: 0,
        treatmentConversionPct: 0,
        holdoutConversionPct: 0,
        liftPct: 0,
      });

      const videoFeed = heatmap.features.find((f) => f.featureKey === 'video_feed');
      const sermonRag = heatmap.features.find((f) => f.featureKey === 'sermon_rag');

      expect(videoFeed).toMatchObject({
        featureKey: 'video_feed',
        activeActors: 9,
        adoptionPct: 90,
        totalEvents: 9,
        eventsPerUser: 1,
        avgDwellSec: 10,
        repeat7dPct: 0,
        trendDeltaPct: 200,
      });

      expect(sermonRag).toMatchObject({
        featureKey: 'sermon_rag',
        activeActors: 2,
        adoptionPct: 20,
        totalEvents: 6,
        eventsPerUser: 3,
        avgDwellSec: 180,
        repeat7dPct: 100,
        // ((100 - 20)/100) * (100 * 0.6 + min(180/3, 40)) = 0.8 * (60 + 40) = 80
        hiddenGemScore: 80,
        trendDeltaPct: 100,
      });

      const gemsResult = await service.getHiddenGems(30, 'all');
      expect(gemsResult.totalActiveActors).toBe(10);
      expect(gemsResult.gems.length).toBeGreaterThanOrEqual(1);
      expect(gemsResult.gems[0].featureKey).toBe('sermon_rag');
      expect(gemsResult.gems.every((g) => g.adoptionPct < 30 && g.activeActors > 0)).toBe(
        true,
      );
    });

    it('computes nudgeSummary CTR and treatment vs holdout lift and filters web catalog', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        {
          actorId: 'u:web-1',
          eventType: 'screen_view',
          featureKey: 'bible_reader',
          durationMs: 60_000,
          createdAt: new Date('2026-12-14T10:00:00.000Z'),
        },
      ]);
      mockPrisma.discoveryNudgeEvent.findMany.mockResolvedValueOnce([
        {
          cohort: 'treatment',
          status: 'converted',
          clickedAt: new Date('2026-12-14T09:05:00.000Z'),
          dismissedAt: null,
          convertedAt: new Date('2026-12-14T09:06:00.000Z'),
        },
        {
          cohort: 'treatment',
          status: 'dismissed',
          clickedAt: null,
          dismissedAt: new Date('2026-12-14T09:10:00.000Z'),
          convertedAt: null,
        },
        {
          cohort: 'holdout',
          status: 'shown',
          clickedAt: null,
          dismissedAt: null,
          convertedAt: null,
        },
        {
          cohort: 'holdout',
          status: 'converted',
          clickedAt: null,
          dismissedAt: null,
          convertedAt: new Date('2026-12-14T09:20:00.000Z'),
        },
      ]);

      const res = await service.getHeatmap(7, 'web');

      expect(mockPrisma.analyticsEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ platform: 'web' }),
        }),
      );
      expect(res.features.some((f) => f.featureKey === 'sermon_rag')).toBe(false);
      expect(res.nudgeSummary).toEqual({
        totalShown: 2,
        totalClicked: 1,
        totalDismissed: 1,
        totalConverted: 1,
        ctrPct: 50,
        treatmentConversionPct: 50,
        holdoutConversionPct: 50,
        liftPct: 0,
      });
    });
  });

  describe('getSettingsHeatmap', () => {
    it('computes nonDefaultPct, toggleChurnPct, and distribution from latest actor states', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        // Actor 1: changes themeMode dark -> system (2 changes => churn; latest is default 'system')
        {
          actorId: 'u:1',
          settingKey: 'themeMode',
          settingValue: 'dark',
          createdAt: new Date('2026-12-10T10:00:00.000Z'),
        },
        {
          actorId: 'u:1',
          settingKey: 'themeMode',
          settingValue: 'system',
          createdAt: new Date('2026-12-11T10:00:00.000Z'),
        },
        // Actor 2: changes themeMode -> dark (1 change => no churn; non-default)
        {
          actorId: 'u:2',
          settingKey: 'themeMode',
          settingValue: 'dark',
          createdAt: new Date('2026-12-12T10:00:00.000Z'),
        },
        // Actor 3: changes themeMode -> light -> dark (2 changes => churn; non-default)
        {
          actorId: 'u:3',
          settingKey: 'themeMode',
          settingValue: 'light',
          createdAt: new Date('2026-12-12T11:00:00.000Z'),
        },
        {
          actorId: 'u:3',
          settingKey: 'themeMode',
          settingValue: 'dark',
          createdAt: new Date('2026-12-13T11:00:00.000Z'),
        },
      ]);

      const res = await service.getSettingsHeatmap(30, 'all');
      const themeRow = res.settings.find((s) => s.settingKey === 'themeMode');

      expect(themeRow).toEqual({
        settingKey: 'themeMode',
        defaultValue: 'system',
        uniqueChangers: 3,
        totalChanges: 5,
        nonDefaultPct: 66.7,
        toggleChurnPct: 66.7,
        distribution: [
          { value: 'dark', count: 2, pct: 66.7, isDefault: false },
          { value: 'system', count: 1, pct: 33.3, isDefault: true },
        ],
      });
      // Includes unused SETTING_DEFAULTS entries too
      expect(res.settings.length).toBeGreaterThanOrEqual(16);
    });
  });

  describe('getActivityGrid', () => {
    it('always returns 168 UTC dow x hour cells with accurate event and uniqueActor counts', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      // 2026-12-13 is Sunday (dow = 0), 2026-12-14 is Monday (dow = 1)
      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        { actorId: 'u:1', createdAt: new Date('2026-12-13T05:10:00.000Z') },
        { actorId: 'u:1', createdAt: new Date('2026-12-13T05:45:00.000Z') },
        { actorId: 'u:2', createdAt: new Date('2026-12-13T05:50:00.000Z') },
        { actorId: 'u:3', createdAt: new Date('2026-12-14T14:00:00.000Z') },
      ]);

      const grid = await service.getActivityGrid(30, 'all');

      expect(grid.cells).toHaveLength(168);
      expect(grid.maxEvents).toBe(3);

      const sunday5am = grid.cells.find((c) => c.dow === 0 && c.hour === 5);
      const monday2pm = grid.cells.find((c) => c.dow === 1 && c.hour === 14);
      const tuesdayMidnight = grid.cells.find((c) => c.dow === 2 && c.hour === 0);

      expect(sunday5am).toEqual({ dow: 0, hour: 5, events: 3, uniqueActors: 2 });
      expect(monday2pm).toEqual({ dow: 1, hour: 14, events: 1, uniqueActors: 1 });
      expect(tuesdayMidnight).toEqual({ dow: 2, hour: 0, events: 0, uniqueActors: 0 });
    });
  });

  describe('AdminAnalyticsController & DTO validation', () => {
    it('enforces AdminGuard at class level and delegates all endpoints', async () => {
      const guards = Reflect.getMetadata('__guards__', AdminAnalyticsController);
      expect(guards).toContain(AdminGuard);

      const getHeatmapSpy = jest.spyOn(service, 'getHeatmap');
      const getSettingsSpy = jest.spyOn(service, 'getSettingsHeatmap');
      const getGridSpy = jest.spyOn(service, 'getActivityGrid');
      const getGemsSpy = jest.spyOn(service, 'getHiddenGems');

      await controller.getHeatmap({ days: 14, platform: 'android' });
      expect(getHeatmapSpy).toHaveBeenCalledWith(14, 'android');

      await controller.getSettings({});
      expect(getSettingsSpy).toHaveBeenCalledWith(30, 'all');

      await controller.getActivityGrid({ days: 7, platform: 'web' });
      expect(getGridSpy).toHaveBeenCalledWith(7, 'web');

      await controller.getHiddenGems({ days: 30, platform: 'ios' });
      expect(getGemsSpy).toHaveBeenCalledWith(30, 'ios');

      const rollupRes = await controller.triggerRollup({ days: 5 });
      expect(rollupService.runRollup).toHaveBeenCalledWith(5);
      expect(rollupRes).toEqual({ daysProcessed: 7, rowsUpserted: 12 });

      await controller.triggerRollup(undefined);
      expect(rollupService.runRollup).toHaveBeenCalledWith(7);
    });

    it('validates AdminAnalyticsQueryDto and AdminRollupBodyDto bounds', async () => {
      const pipe = new ValidationPipe({ whitelist: true, transform: true });

      const query = await pipe.transform(
        { days: '14', platform: 'android' },
        { type: 'query', metatype: AdminAnalyticsQueryDto },
      );
      expect(query).toEqual({ days: 14, platform: 'android' });

      await expect(
        pipe.transform(
          { days: '91', platform: 'all' },
          { type: 'query', metatype: AdminAnalyticsQueryDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          { days: '30', platform: 'smartwatch' },
          { type: 'query', metatype: AdminAnalyticsQueryDto },
        ),
      ).rejects.toThrow(BadRequestException);

      const body = await pipe.transform(
        { days: '10' },
        { type: 'body', metatype: AdminRollupBodyDto },
      );
      expect(body).toEqual({ days: 10 });
    });
  });
});
