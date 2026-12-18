import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { AdminGuard } from '../../guards/admin.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AdminAnalyticsController } from './admin-analytics.controller';
import { AdminAnalyticsService } from './admin-analytics.service';
import { AdminUsageTrendsService } from './admin-usage-trends.service';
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
  let usageTrendsService: AdminUsageTrendsService;
  let rollupService: { runRollup: jest.Mock };
  let controller: AdminAnalyticsController;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma = createMockPrisma();
    service = new AdminAnalyticsService(mockPrisma as unknown as PrismaService);
    usageTrendsService = new AdminUsageTrendsService(
      mockPrisma as unknown as PrismaService,
    );
    rollupService = {
      runRollup: jest.fn().mockResolvedValue({ daysProcessed: 7, rowsUpserted: 12 }),
    };
    controller = new AdminAnalyticsController(
      service,
      rollupService as unknown as AnalyticsRollupService,
      usageTrendsService,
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
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T16:00:00.000Z'));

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

    it('places delayed activity at its occurrence time, not receipt', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T18:00:00Z'));
      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        {
          actorId: 'actor-1',
          featureKey: 'bible_reader',
          metadata: { tzOffsetMinutes: 330, _analyticsOccurrenceSource: 'client' },
          createdAt: new Date('2026-12-14T17:59:00Z'),
          clientTimestamp: new Date('2026-12-13T03:05:00Z'),
        },
        {
          actorId: 'outside-window',
          featureKey: 'bible_reader',
          metadata: {},
          createdAt: new Date('2026-12-14T17:59:00Z'),
          clientTimestamp: new Date('2026-11-13T03:05:00Z'),
        },
      ]);
      const result = await service.getActivityGrid(7, 'android', 0, 'user_local');
      expect(result.cells[8]).toMatchObject({ dow: 0, hour: 8, events: 1 });
      expect(result.cells.filter((cell) => cell.events > 0)).toHaveLength(1);
    });

    it('supports ops tzOffsetMinutes, user_local metadata fallback, featureKey filter, and topFeatureKey', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      // 2026-12-13T21:00:00Z + 330m (IST) = 2026-12-14 (Mon, dow=1) 02:30 -> hour 2
      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        {
          actorId: 'u:1',
          featureKey: 'bible_reader',
          metadata: { tzOffsetMinutes: 330 },
          createdAt: new Date('2026-12-13T21:00:00.000Z'),
        },
        {
          actorId: 'u:2',
          featureKey: 'bible_reader',
          metadata: {},
          createdAt: new Date('2026-12-13T21:10:00.000Z'),
        },
        {
          actorId: 'u:3',
          featureKey: 'shorts',
          metadata: { tzOffsetMinutes: -300 }, // 16:00 local Sun (dow=0, hour=16)
          createdAt: new Date('2026-12-13T21:05:00.000Z'),
        },
        {
          actorId: 'u:4',
          featureKey: 'articles',
          metadata: { tzOffsetMinutes: -300 }, // tie 1 vs 1 on Sun 16:00 -> alphabetical 'articles' wins
          createdAt: new Date('2026-12-13T21:06:00.000Z'),
        },
      ]);

      // user_local with fallback 330: u:1 -> Mon 02:00, u:2 -> Mon 02:00 (fallback 330), u:3/u:4 -> Sun 16:00
      const userLocalGrid = await service.getActivityGrid(
        30,
        'all',
        330,
        'user_local',
      );
      expect(userLocalGrid.tzOffsetMinutes).toBe(330);
      expect(userLocalGrid.timeBasis).toBe('user_local');

      const mon2am = userLocalGrid.cells.find((c) => c.dow === 1 && c.hour === 2);
      expect(mon2am).toEqual({
        dow: 1,
        hour: 2,
        events: 2,
        uniqueActors: 2,
        topFeatureKey: 'bible_reader',
      });

      const sun4pm = userLocalGrid.cells.find((c) => c.dow === 0 && c.hour === 16);
      expect(sun4pm).toEqual({
        dow: 0,
        hour: 16,
        events: 2,
        uniqueActors: 2,
        topFeatureKey: 'articles',
      });

      // featureKey filter passes directly into Prisma where clause
      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        {
          actorId: 'u:1',
          featureKey: 'bible_reader',
          metadata: {},
          createdAt: new Date('2026-12-14T00:00:00.000Z'),
        },
        {
          actorId: 'u:2',
          featureKey: 'bible_reader',
          metadata: {},
          createdAt: new Date('2026-12-14T00:10:00.000Z'),
        },
      ]);

      const filteredGrid = await service.getActivityGrid(
        14,
        'android',
        0,
        'ops',
        '  bible_reader  ',
      );
      expect(mockPrisma.analyticsEvent.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            platform: 'android',
            featureKey: 'bible_reader',
          }),
        }),
      );
      expect(filteredGrid.featureKey).toBe('bible_reader');
      expect(
        filteredGrid.cells.find((c) => c.dow === 1 && c.hour === 0),
      ).toEqual({
        dow: 1,
        hour: 0,
        events: 2,
        uniqueActors: 2,
        topFeatureKey: 'bible_reader',
      });
    });
  });

  describe('getAiSearchQuality', () => {
    it('handles empty datasets gracefully and passes platform filter when non-all', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([]);

      const emptyRes = await service.getAiSearchQuality(14, 'backend');

      expect(mockPrisma.analyticsEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            eventType: { in: ['vector_search', 'llm_call', 'feature_action'] },
            createdAt: { gte: expect.any(Date) },
            platform: 'backend',
          },
        }),
      );
      expect(emptyRes).toEqual({
        days: 14,
        platform: 'backend',
        generatedAt: '2026-12-14T12:00:00.000Z',
        vectorSearch: {
          totalSearches: 0,
          zeroResultCount: 0,
          zeroResultRatePct: 0,
          degradedCount: 0,
          degradedRatePct: 0,
          cacheHitRatePct: 0,
          avgLatencyMs: 0,
          p50LatencyMs: 0,
          p95LatencyMs: 0,
          avgTopScore: null,
          totalResultClicks: 0,
          ctrPct: 0,
          avgClickedRank: null,
          reformulationCount: 0,
          reformulationRatePct: 0,
          bySource: [],
        },
        llmCalls: {
          totalCalls: 0,
          successRatePct: 0,
          cacheHitRatePct: 0,
          fallbackRatePct: 0,
          errorRatePct: 0,
          avgLatencyMs: 0,
          p50LatencyMs: 0,
          p95LatencyMs: 0,
          totalPromptTokens: 0,
          totalCompletionTokens: 0,
          totalTokens: 0,
          queryChangedRatePct: 0,
          byModel: [],
        },
      });
    });

    it('computes multi-source vector metrics, clicks, reformulations, and multi-model LLM metrics', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        // Vector search events (6 total across 5 sources)
        // video_vector (3 searches -> top source)
        {
          eventType: 'vector_search',
          featureKey: 'video_search',
          actionName: 'query',
          durationMs: 120,
          metadata: {
            source: 'video_vector',
            namespace: 'videos',
            resultCount: 10,
            topScore: 0.914,
            degraded: false,
            cacheHit: false,
          },
          createdAt: new Date('2026-12-14T08:00:00.000Z'),
        },
        {
          eventType: 'vector_search',
          featureKey: 'video_search',
          actionName: 'query',
          durationMs: 200,
          metadata: {
            source: 'video_vector',
            namespace: 'videos',
            resultCount: 0,
            topScore: null,
            degraded: true,
            cacheHit: false,
          },
          createdAt: new Date('2026-12-14T08:05:00.000Z'),
        },
        {
          eventType: 'vector_search',
          featureKey: 'video_search',
          actionName: 'query',
          durationMs: 100,
          metadata: {
            source: 'video_vector',
            namespace: 'videos',
            resultCount: 4,
            topScore: 0.85,
            degraded: false,
            cacheHit: false,
          },
          createdAt: new Date('2026-12-14T08:10:00.000Z'),
        },
        // bible_search (1 search, cache hit)
        {
          eventType: 'vector_search',
          featureKey: 'bible_search',
          actionName: 'query',
          durationMs: 40,
          metadata: {
            source: 'bible_search',
            namespace: 'default',
            resultCount: 5,
            topScore: 0.84,
            cacheHit: true,
          },
          createdAt: new Date('2026-12-14T08:15:00.000Z'),
        },
        // sermon_moments (1 search)
        {
          eventType: 'vector_search',
          featureKey: 'sermon_rag',
          actionName: 'query',
          durationMs: 300,
          metadata: {
            source: 'sermon_moments',
            namespace: 'video-chunks',
            resultCount: 7,
            topScore: 0.78,
          },
          createdAt: new Date('2026-12-14T08:20:00.000Z'),
        },
        // sermon_vector_backend (1 search, 0 results)
        {
          eventType: 'vector_search',
          featureKey: 'sermon_rag',
          actionName: 'query',
          durationMs: 140,
          metadata: {
            source: 'sermon_vector_backend',
            namespace: 'sermons',
            resultCount: 0,
          },
          createdAt: new Date('2026-12-14T08:25:00.000Z'),
        },

        // Clicks, reformulations, and unrelated feature_actions
        {
          eventType: 'feature_action',
          featureKey: 'video_search',
          actionName: 'search_result_click',
          durationMs: 0,
          metadata: { rank: 1 },
          createdAt: new Date('2026-12-14T08:26:00.000Z'),
        },
        {
          eventType: 'feature_action',
          featureKey: 'sermon_rag',
          actionName: 'result_click',
          durationMs: 0,
          metadata: { rank: 4 },
          createdAt: new Date('2026-12-14T08:27:00.000Z'),
        },
        {
          eventType: 'feature_action',
          featureKey: 'video_search',
          actionName: 'search_reformulation',
          durationMs: 0,
          metadata: {},
          createdAt: new Date('2026-12-14T08:28:00.000Z'),
        },
        // Unrelated feature_action MUST NOT affect clicks or reformulations
        {
          eventType: 'feature_action',
          featureKey: 'bible_reader',
          actionName: 'bible_read',
          durationMs: 0,
          metadata: { rank: 99 },
          createdAt: new Date('2026-12-14T08:29:00.000Z'),
        },

        // LLM calls (5 total across 2 models)
        // gemini-2.5-flash-lite: 3 calls (ok, cache_hit, error)
        {
          eventType: 'llm_call',
          featureKey: 'sermon_rag',
          actionName: 'ok',
          durationMs: 420,
          metadata: {
            model: 'gemini-2.5-flash-lite',
            status: 'ok',
            promptTokens: 100,
            completionTokens: 40,
            totalTokens: 140,
            queryChanged: true,
          },
          createdAt: new Date('2026-12-14T09:00:00.000Z'),
        },
        {
          eventType: 'llm_call',
          featureKey: 'sermon_rag',
          actionName: 'cache_hit',
          durationMs: 2,
          metadata: {
            model: 'gemini-2.5-flash-lite',
            status: 'cache_hit',
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
            queryChanged: true,
          },
          createdAt: new Date('2026-12-14T09:01:00.000Z'),
        },
        {
          eventType: 'llm_call',
          featureKey: 'sermon_rag',
          actionName: 'error',
          durationMs: 1200,
          metadata: {
            model: 'gemini-2.5-flash-lite',
            status: 'error',
            promptTokens: 100,
            completionTokens: 0,
            totalTokens: 100,
            queryChanged: false,
          },
          createdAt: new Date('2026-12-14T09:02:00.000Z'),
        },
        // gemini-2.5-flash: 2 calls (fallback, ok)
        {
          eventType: 'llm_call',
          featureKey: 'sermon_rag',
          actionName: 'fallback',
          durationMs: 680,
          metadata: {
            model: 'gemini-2.5-flash',
            status: 'fallback',
            promptTokens: 120,
            completionTokens: 50,
            totalTokens: 170,
            queryChanged: true,
          },
          createdAt: new Date('2026-12-14T09:03:00.000Z'),
        },
        {
          eventType: 'llm_call',
          featureKey: 'sermon_rag',
          actionName: 'ok',
          durationMs: 500,
          metadata: {
            model: 'gemini-2.5-flash',
            status: 'ok',
            promptTokens: 110,
            completionTokens: 35,
            queryChanged: false,
          },
          createdAt: new Date('2026-12-14T09:04:00.000Z'),
        },
      ]);

      const res = await service.getAiSearchQuality(30, 'all');

      expect(res.days).toBe(30);
      expect(res.platform).toBe('all');
      expect(res.generatedAt).toBe('2026-12-14T12:00:00.000Z');

      // Vector latencies sorted: [40, 100, 120, 140, 200, 300]
      // sum = 900 -> avg = 150; p50 = idx ceil(3)-1=2 -> 120; p95 = idx ceil(5.7)-1=5 -> 300
      // Top scores: (0.914 + 0.85 + 0.84 + 0.78) / 4 = 3.384 / 4 = 0.846 -> 0.85
      expect(res.vectorSearch).toEqual({
        totalSearches: 6,
        zeroResultCount: 2,
        zeroResultRatePct: 33.3,
        degradedCount: 1,
        degradedRatePct: 16.7,
        cacheHitRatePct: 16.7,
        avgLatencyMs: 150,
        p50LatencyMs: 120,
        p95LatencyMs: 300,
        avgTopScore: 0.85,
        totalResultClicks: 2,
        ctrPct: 33.3,
        avgClickedRank: 2.5,
        reformulationCount: 1,
        reformulationRatePct: 16.7,
        bySource: [
          {
            source: 'video_vector',
            label: 'Video Search',
            namespace: 'videos',
            searches: 3,
            zeroResultCount: 1,
            zeroResultRatePct: 33.3,
            degradedCount: 1,
            degradedRatePct: 33.3,
            avgLatencyMs: 140,
            avgTopScore: 0.88,
          },
          {
            source: 'bible_search',
            label: 'Bible Search',
            namespace: 'default',
            searches: 1,
            zeroResultCount: 0,
            zeroResultRatePct: 0,
            degradedCount: 0,
            degradedRatePct: 0,
            avgLatencyMs: 40,
            avgTopScore: 0.84,
          },
          {
            source: 'sermon_moments',
            label: 'Sermon Moments (Mobile)',
            namespace: 'video-chunks',
            searches: 1,
            zeroResultCount: 0,
            zeroResultRatePct: 0,
            degradedCount: 0,
            degradedRatePct: 0,
            avgLatencyMs: 300,
            avgTopScore: 0.78,
          },
          {
            source: 'sermon_vector_backend',
            label: 'Sermon Search (Backend)',
            namespace: 'sermons',
            searches: 1,
            zeroResultCount: 1,
            zeroResultRatePct: 100,
            degradedCount: 0,
            degradedRatePct: 0,
            avgLatencyMs: 140,
            avgTopScore: null,
          },
        ],
      });

      // LLM latencies sorted: [2, 420, 500, 680, 1200]
      // avg = 2802 / 5 = 560.4 -> 560; p50 = 500; p95 = 1200
      expect(res.llmCalls).toEqual({
        totalCalls: 5,
        successRatePct: 80,
        cacheHitRatePct: 20,
        fallbackRatePct: 20,
        errorRatePct: 20,
        avgLatencyMs: 560,
        p50LatencyMs: 500,
        p95LatencyMs: 1200,
        totalPromptTokens: 430,
        totalCompletionTokens: 125,
        totalTokens: 555,
        queryChangedRatePct: 60,
        byModel: [
          {
            model: 'gemini-2.5-flash-lite',
            calls: 3,
            successCount: 2,
            successRatePct: 66.7,
            avgLatencyMs: 541,
            p95LatencyMs: 1200,
            totalTokens: 240,
          },
          {
            model: 'gemini-2.5-flash',
            calls: 2,
            successCount: 2,
            successRatePct: 100,
            avgLatencyMs: 590,
            p95LatencyMs: 680,
            totalTokens: 315,
          },
        ],
      });
    });

    it('falls back to raw source name when unmapped and reads metadata latencyMs and isReformulation', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        {
          eventType: 'vector_search',
          featureKey: 'custom_catalog_index',
          actionName: 'query',
          durationMs: 0,
          metadata: {
            source: 'custom_catalog_index',
            latencyMs: 75,
            resultCount: 2,
            isReformulation: true,
          },
          createdAt: new Date('2026-12-14T10:00:00.000Z'),
        },
        {
          eventType: 'vector_search',
          featureKey: 'custom_catalog_index',
          actionName: 'query',
          durationMs: 125,
          metadata: {
            source: 'custom_catalog_index',
            namespace: 'custom-ns',
            resultCount: 1,
          },
          createdAt: new Date('2026-12-14T10:01:00.000Z'),
        },
      ]);

      const res = await service.getAiSearchQuality(7, 'all');
      expect(res.vectorSearch.reformulationCount).toBe(1);
      expect(res.vectorSearch.reformulationRatePct).toBe(50);
      expect(res.vectorSearch.avgLatencyMs).toBe(100);
      expect(res.vectorSearch.bySource).toEqual([
        {
          source: 'custom_catalog_index',
          label: 'custom_catalog_index',
          namespace: 'custom-ns',
          searches: 2,
          zeroResultCount: 0,
          zeroResultRatePct: 0,
          degradedCount: 0,
          degradedRatePct: 0,
          avgLatencyMs: 100,
          avgTopScore: null,
        },
      ]);
    });

    it('counts vector_result_clicked, timeout/rate_limited errors, fallbackAttempts, and changedQuery', async () => {
      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        {
          eventType: 'vector_search',
          featureKey: 'sermon_rag',
          actionName: 'sermon_moments',
          durationMs: 120,
          metadata: { source: 'sermon_moments', namespace: 'video-chunks', resultCount: 4, topScore: 0.85 },
          createdAt: new Date('2026-12-14T10:00:00.000Z'),
        },
        {
          eventType: 'feature_action',
          featureKey: 'sermon_rag',
          actionName: 'vector_result_clicked',
          durationMs: 0,
          metadata: { source: 'sermon_moments', rank: 2, score: 0.85 },
          createdAt: new Date('2026-12-14T10:00:02.000Z'),
        },
        {
          eventType: 'llm_call',
          featureKey: 'sermon_rag',
          actionName: 'query_expansion',
          durationMs: 600,
          metadata: { model: 'gemini-2.5-flash-lite', status: 'ok', fallbackAttempts: 1, changedQuery: true, totalTokens: 120 },
          createdAt: new Date('2026-12-14T10:00:01.000Z'),
        },
        {
          eventType: 'llm_call',
          featureKey: 'sermon_rag',
          actionName: 'query_expansion',
          durationMs: 3500,
          metadata: { model: 'gemini-2.5-flash-lite', status: 'timeout' },
          createdAt: new Date('2026-12-14T10:00:03.000Z'),
        },
      ]);

      const res = await service.getAiSearchQuality(30, 'all');
      expect(res.vectorSearch.totalResultClicks).toBe(1);
      expect(res.vectorSearch.ctrPct).toBe(100);
      expect(res.vectorSearch.avgClickedRank).toBe(2);
      expect(res.llmCalls.errorRatePct).toBe(50);
      expect(res.llmCalls.fallbackRatePct).toBe(50);
      expect(res.llmCalls.queryChangedRatePct).toBe(50);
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
      const getAiQualitySpy = jest.spyOn(service, 'getAiSearchQuality');

      await controller.getHeatmap({ days: 14, platform: 'android' });
      expect(getHeatmapSpy).toHaveBeenCalledWith(14, 'android');

      await controller.getSettings({});
      expect(getSettingsSpy).toHaveBeenCalledWith(30, 'android');

      await controller.getActivityGrid({ days: 7, platform: 'android' });
      expect(getGridSpy).toHaveBeenCalledWith(7, 'android', 0, 'ops', undefined);

      await controller.getHiddenGems({ days: 30, platform: 'android' });
      expect(getGemsSpy).toHaveBeenCalledWith(30, 'android');

      await controller.getAiSearchQuality({ days: 7, platform: 'android' });
      expect(getAiQualitySpy).toHaveBeenCalledWith(7, 'android');

      await controller.getAiSearchQuality({});
      expect(getAiQualitySpy).toHaveBeenCalledWith(30, 'android');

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
          { days: '91', platform: 'android' },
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
