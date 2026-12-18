import 'reflect-metadata';
import { BadRequestException, Logger, ValidationPipe } from '@nestjs/common';
import { CurrentUser } from '../../guards/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import {
  classifyQueryType,
  FEATURE_CATALOG,
  normalizeFeatureKey,
  SETTING_DEFAULTS,
} from './analytics.catalog';
import { AnalyticsRollupService } from './analytics-rollup.service';
import { AnalyticsService, formatUtcDate } from './analytics.service';
import { IngestAnalyticsBatchDto } from './dto/ingest-analytics.dto';

interface MockPrisma {
  analyticsEvent: {
    create: jest.Mock;
    createMany: jest.Mock;
    findMany: jest.Mock;
    deleteMany: jest.Mock;
  };
  userFeatureSummary: {
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  discoveryNudgeEvent: {
    updateMany: jest.Mock;
  };
  featureUsageDaily: {
    upsert: jest.Mock;
  };
}

function createMockPrisma(): MockPrisma {
  return {
    analyticsEvent: {
      create: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    userFeatureSummary: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
    },
    discoveryNudgeEvent: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    featureUsageDaily: {
      upsert: jest.fn().mockResolvedValue({}),
    },
  };
}

describe('AnalyticsService & AnalyticsRollupService', () => {
  let mockPrisma: MockPrisma;
  let service: AnalyticsService;
  let rollupService: AnalyticsRollupService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma = createMockPrisma();
    service = new AnalyticsService(mockPrisma as unknown as PrismaService);
    rollupService = new AnalyticsRollupService(mockPrisma as unknown as PrismaService);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('catalog & normalization', () => {
    it('defines all 19 canonical features and 16 default settings', () => {
      expect(FEATURE_CATALOG).toHaveLength(19);
      expect(Object.keys(SETTING_DEFAULTS)).toHaveLength(16);
      expect(normalizeFeatureKey('bible_reader')).toBe('bible_reader');
      expect(normalizeFeatureKey('unknown_widget')).toBe('other');
    });

    it('classifies queries privacy-safely into verse_ref, question, short_keyword, and phrase', () => {
      expect(classifyQueryType('John 3:16')).toBe('verse_ref');
      expect(classifyQueryType('1 Cor 13')).toBe('verse_ref');
      expect(classifyQueryType('Psalm 23:1-6')).toBe('verse_ref');
      expect(classifyQueryType('Song of Solomon 2:1')).toBe('verse_ref');
      expect(classifyQueryType('gen 1:1')).toBe('verse_ref');

      expect(classifyQueryType('What is grace?')).toBe('question');
      expect(classifyQueryType('How to forgive others')).toBe('question');
      expect(classifyQueryType('who is Melchizedek')).toBe('question');
      expect(classifyQueryType('where did Paul preach')).toBe('question');
      expect(classifyQueryType('when did Pentecost happen')).toBe('question');
      expect(classifyQueryType('why do we suffer')).toBe('question');
      expect(classifyQueryType('faith?')).toBe('question');

      expect(classifyQueryType('grace')).toBe('short_keyword');
      expect(classifyQueryType('holy spirit')).toBe('short_keyword');
      expect(classifyQueryType('part 2')).toBe('short_keyword');
      expect(classifyQueryType('   ')).toBe('short_keyword');

      expect(classifyQueryType('walking in the spirit')).toBe('phrase');
      expect(classifyQueryType('howard sermon on grace')).toBe('phrase');
    });
  });

  describe('recordServerEvent', () => {
    it('records a non-blocking server event with default backend fields', () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T10:00:00.000Z'));

      const returnVal = service.recordServerEvent({
        eventType: 'vector_search',
        featureKey: 'sermon_vector_backend',
        actionName: 'hybrid_query',
        durationMs: 142.4,
        metadata: { source: 'sermon_vector_backend', resultCount: 5 },
      });

      expect(returnVal).toBeUndefined();
      expect(mockPrisma.analyticsEvent.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.analyticsEvent.create).toHaveBeenCalledWith({
        data: {
          actorId: 'system:backend',
          userId: null,
          deviceId: 'backend',
          platform: 'backend',
          eventType: 'vector_search',
          featureKey: 'sermon_vector_backend',
          actionName: 'hybrid_query',
          durationMs: 142,
          metadata: { source: 'sermon_vector_backend', resultCount: 5 },
          clientTimestamp: new Date('2026-12-14T10:00:00.000Z'),
        },
      });
    });

    it('preserves explicit actorId, userId extraction, deviceId, and platform', () => {
      service.recordServerEvent({
        eventType: 'llm_call',
        featureKey: 'sermon_rag',
        actionName: 'ok',
        durationMs: 380,
        actorId: 'u:user-99',
        deviceId: 'srv-node-1',
        platform: 'backend',
        metadata: { model: 'gemini-2.5-flash-lite', totalTokens: 120 },
      });

      expect(mockPrisma.analyticsEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actorId: 'u:user-99',
          userId: 'user-99',
          deviceId: 'srv-node-1',
          platform: 'backend',
          eventType: 'llm_call',
          featureKey: 'sermon_rag',
          actionName: 'ok',
          durationMs: 380,
        }),
      });
    });

    it('swallows async rejections and sync errors while logging a warning', async () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

      mockPrisma.analyticsEvent.create.mockRejectedValueOnce(new Error('DB unreachable'));
      expect(() =>
        service.recordServerEvent({
          eventType: 'vector_search',
          featureKey: 'video_vector',
        }),
      ).not.toThrow();

      await Promise.resolve();
      await Promise.resolve();

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('DB unreachable'),
      );

      mockPrisma.analyticsEvent.create.mockImplementationOnce(() => {
        throw new Error('sync prisma failure');
      });
      expect(() =>
        service.recordServerEvent({
          eventType: 'llm_call',
          featureKey: 'sermon_rag',
        }),
      ).not.toThrow();

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('sync prisma failure'),
      );
    });
  });

  describe('ingestBatch', () => {
    it('records server-controlled time provenance for old, missing, and future events', async () => {
      const now = new Date('2026-12-14T12:00:00Z');
      jest.useFakeTimers().setSystemTime(now);
      await service.ingestBatch({
        deviceId: 'timestamp-device',
        platform: 'android',
        appVersion: '2.0',
        events: [
          { eventType: 'screen_view', featureKey: 'bible_reader', metadata: { keep: 'me', _analyticsOccurrenceSource: 'client' } },
          { eventType: 'screen_view', featureKey: 'bible_reader', clientTimestamp: 'invalid' },
          { eventType: 'screen_view', featureKey: 'bible_reader', clientTimestamp: '2026-12-14T13:00:00Z' },
          { eventType: 'screen_view', featureKey: 'bible_reader', clientTimestamp: '2026-12-13T10:00:00Z', appVersion: '1.0',
            metadata: { _analyticsOccurrenceSource: 'receipt' } },
        ],
      });
      const [{ data }] = mockPrisma.analyticsEvent.createMany.mock.calls[0];
      expect(data.map((row: { clientTimestamp: Date }) => row.clientTimestamp))
        .toEqual([now, now, now, new Date('2026-12-13T10:00:00Z')]);
      expect(data.map((row: { appVersion: string }) => row.appVersion))
        .toEqual(['2.0', '2.0', '2.0', '1.0']);
      expect(data.map((row: { metadata: unknown }) => row.metadata)).toEqual([
        { keep: 'me', _analyticsOccurrenceSource: 'receipt' },
        { _analyticsOccurrenceSource: 'receipt' },
        { _analyticsOccurrenceSource: 'receipt' },
        { _analyticsOccurrenceSource: 'client' },
      ]);
    });

    it('ingests guest batch with d:<deviceId> and computes setting isDefaultValue', async () => {
      const dto: IngestAnalyticsBatchDto = {
        deviceId: 'device-abc-123',
        platform: 'android',
        appVersion: '1.2.0',
        events: [
          {
            eventType: 'setting_change',
            featureKey: 'settings',
            settingKey: 'themeMode',
            settingValue: 'dark',
            previousValue: 'system',
            clientTimestamp: '2026-12-14T01:00:00.000Z',
          },
          {
            eventType: 'setting_change',
            featureKey: 'unlisted_feature',
            settingKey: 'autoplayEnabled',
            settingValue: 'true',
          },
        ],
      };

      const result = await service.ingestBatch(dto);

      expect(result).toEqual({ accepted: 2, actorId: 'd:device-abc-123' });
      expect(mockPrisma.analyticsEvent.createMany).toHaveBeenCalledTimes(1);
      const callArg = mockPrisma.analyticsEvent.createMany.mock.calls[0][0];
      expect(callArg.data).toHaveLength(2);
      expect(callArg.data[0]).toMatchObject({
        actorId: 'd:device-abc-123',
        userId: null,
        deviceId: 'device-abc-123',
        platform: 'android',
        featureKey: 'settings',
        isDefaultValue: false,
      });
      expect(callArg.data[1]).toMatchObject({
        actorId: 'd:device-abc-123',
        featureKey: 'other',
        isDefaultValue: true,
      });
      expect(mockPrisma.userFeatureSummary.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.discoveryNudgeEvent.updateMany).toHaveBeenCalledTimes(1);
      expect(mockPrisma.discoveryNudgeEvent.updateMany).toHaveBeenCalledWith({
        where: {
          actorId: 'd:device-abc-123',
          featureKey: 'setting:themeMode',
          status: { in: ['shown', 'clicked'] },
          convertedAt: null,
        },
        data: {
          status: 'converted',
          convertedAt: expect.any(Date),
        },
      });
    });

    it('auto-converts open setting:isAmoled nudge when setting_change adopts non-default value', async () => {
      await service.ingestBatch({
        deviceId: 'device-amoled-1',
        platform: 'android',
        events: [
          {
            eventType: 'setting_change',
            featureKey: 'settings',
            settingKey: 'isAmoled',
            settingValue: 'true',
            previousValue: 'false',
          },
          {
            eventType: 'setting_change',
            featureKey: 'settings',
            settingKey: 'isAmoled',
            settingValue: 'true',
          },
        ],
      });

      expect(mockPrisma.discoveryNudgeEvent.updateMany).toHaveBeenCalledTimes(1);
      expect(mockPrisma.discoveryNudgeEvent.updateMany).toHaveBeenCalledWith({
        where: {
          actorId: 'd:device-amoled-1',
          featureKey: 'setting:isAmoled',
          status: { in: ['shown', 'clicked'] },
          convertedAt: null,
        },
        data: {
          status: 'converted',
          convertedAt: expect.any(Date),
        },
      });

      // Resetting back to default ('false') must NOT trigger conversion
      mockPrisma.discoveryNudgeEvent.updateMany.mockClear();
      await service.ingestBatch({
        deviceId: 'device-amoled-1',
        platform: 'android',
        events: [
          {
            eventType: 'setting_change',
            featureKey: 'settings',
            settingKey: 'isAmoled',
            settingValue: 'false',
          },
        ],
      });
      expect(mockPrisma.discoveryNudgeEvent.updateMany).not.toHaveBeenCalled();
    });

    it('ingests authenticated batch with u:<userId> and creates UserFeatureSummary for screen_view', async () => {
      const user: CurrentUser = {
        userId: 'user-42',
        email: 'disciple@example.com',
        role: 'USER',
      };
      const dto: IngestAnalyticsBatchDto = {
        deviceId: 'device-xyz-999',
        platform: 'web',
        events: [
          {
            eventType: 'screen_view',
            featureKey: 'bible_reader',
            durationMs: 12000,
          },
        ],
      };

      const result = await service.ingestBatch(dto, user);

      expect(result).toEqual({ accepted: 1, actorId: 'u:user-42' });
      expect(mockPrisma.userFeatureSummary.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actorId: 'u:user-42',
          userId: 'user-42',
          deviceId: 'device-xyz-999',
          featureKey: 'bible_reader',
          platform: 'web',
          totalEvents: 1,
          totalDurationMs: 12000n,
          activeDaysCount: 1,
          lastActiveDay: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        }),
      });
    });

    it('does NOT upsert UserFeatureSummary for nudge_shown, and converts open nudges on real usage', async () => {
      await service.ingestBatch({
        deviceId: 'device-nudge-1',
        platform: 'ios',
        events: [
          {
            eventType: 'nudge_shown',
            featureKey: 'sermon_rag',
          },
        ],
      });

      expect(mockPrisma.userFeatureSummary.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.userFeatureSummary.create).not.toHaveBeenCalled();
      expect(mockPrisma.userFeatureSummary.update).not.toHaveBeenCalled();
      expect(mockPrisma.discoveryNudgeEvent.updateMany).not.toHaveBeenCalled();

      await service.ingestBatch({
        deviceId: 'device-nudge-1',
        platform: 'ios',
        events: [
          {
            eventType: 'feature_action',
            featureKey: 'sermon_rag',
            actionName: 'ask_question',
            durationMs: 4500,
          },
        ],
      });

      expect(mockPrisma.userFeatureSummary.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.discoveryNudgeEvent.updateMany).toHaveBeenCalledWith({
        where: {
          actorId: 'd:device-nudge-1',
          featureKey: 'sermon_rag',
          status: { in: ['shown', 'clicked'] },
          convertedAt: null,
        },
        data: {
          status: 'converted',
          convertedAt: expect.any(Date),
        },
      });
    });

    it('increments activeDaysCount only when lastActiveDay differs from todayUtc', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      // Same UTC day: activeDaysCount must NOT increment
      mockPrisma.userFeatureSummary.findUnique.mockResolvedValueOnce({
        id: 'sum-1',
        actorId: 'd:dev-day-1',
        userId: null,
        deviceId: 'dev-day-1',
        featureKey: 'shorts',
        platform: 'android',
        totalEvents: 3,
        totalDurationMs: 5000n,
        activeDaysCount: 1,
        lastActiveDay: '2026-12-14',
      });

      await service.ingestBatch({
        deviceId: 'dev-day-1',
        platform: 'android',
        events: [
          { eventType: 'screen_view', featureKey: 'shorts', durationMs: 2000 },
          { eventType: 'feature_action', featureKey: 'shorts', durationMs: 1000 },
        ],
      });

      expect(mockPrisma.userFeatureSummary.update).toHaveBeenCalledWith({
        where: {
          actorId_featureKey: { actorId: 'd:dev-day-1', featureKey: 'shorts' },
        },
        data: {
          userId: null,
          deviceId: 'dev-day-1',
          platform: 'android',
          totalEvents: { increment: 2 },
          totalDurationMs: { increment: 3000n },
          lastUsedAt: expect.any(Date),
        },
      });

      // New UTC day: activeDaysCount MUST increment
      mockPrisma.userFeatureSummary.findUnique.mockResolvedValueOnce({
        id: 'sum-1',
        actorId: 'd:dev-day-1',
        userId: null,
        deviceId: 'dev-day-1',
        featureKey: 'shorts',
        platform: 'android',
        totalEvents: 5,
        totalDurationMs: 8000n,
        activeDaysCount: 1,
        lastActiveDay: '2026-12-13',
      });

      await service.ingestBatch({
        deviceId: 'dev-day-1',
        platform: 'android',
        events: [{ eventType: 'screen_view', featureKey: 'shorts', durationMs: 1500 }],
      });

      expect(mockPrisma.userFeatureSummary.update).toHaveBeenLastCalledWith({
        where: {
          actorId_featureKey: { actorId: 'd:dev-day-1', featureKey: 'shorts' },
        },
        data: {
          userId: null,
          deviceId: 'dev-day-1',
          platform: 'android',
          totalEvents: { increment: 1 },
          totalDurationMs: { increment: 1500n },
          lastUsedAt: expect.any(Date),
          activeDaysCount: { increment: 1 },
          lastActiveDay: '2026-12-14',
        },
      });
    });

    it('ingests vector_search and llm_call events via ingestBatch without updating UserFeatureSummary', async () => {
      const dto: IngestAnalyticsBatchDto = {
        deviceId: 'device-ai-1',
        platform: 'android',
        events: [
          {
            eventType: 'vector_search',
            featureKey: 'sermon_rag',
            durationMs: 210,
            metadata: {
              source: 'sermon_moments',
              namespace: 'video-chunks',
              resultCount: 8,
              topScore: 0.89,
            },
          },
          {
            eventType: 'llm_call',
            featureKey: 'sermon_rag',
            actionName: 'ok',
            durationMs: 410,
            metadata: {
              model: 'gemini-2.5-flash-lite',
              status: 'ok',
              promptTokens: 80,
              completionTokens: 30,
              queryChanged: true,
            },
          },
        ],
      };

      const res = await service.ingestBatch(dto);
      expect(res).toEqual({ accepted: 2, actorId: 'd:device-ai-1' });
      expect(mockPrisma.analyticsEvent.createMany).toHaveBeenCalledTimes(1);
      const rows = mockPrisma.analyticsEvent.createMany.mock.calls[0][0].data;
      expect(rows[0]).toMatchObject({
        eventType: 'vector_search',
        featureKey: 'sermon_rag',
        durationMs: 210,
      });
      expect(rows[1]).toMatchObject({
        eventType: 'llm_call',
        featureKey: 'sermon_rag',
        actionName: 'ok',
        durationMs: 410,
      });
      expect(mockPrisma.userFeatureSummary.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.userFeatureSummary.create).not.toHaveBeenCalled();
    });
  });

  describe('DTO validation', () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });

    it('accepts a valid batch and strips unknown fields', async () => {
      const transformed = await pipe.transform(
        {
          deviceId: 'device-valid-001',
          platform: 'web',
          extraTopField: 'strip-me',
          events: [
            {
              eventType: 'screen_view',
              featureKey: 'bible_reader',
              durationMs: 5000,
              extraNestedField: 'strip-me',
            },
          ],
        },
        { type: 'body', metatype: IngestAnalyticsBatchDto },
      );

      expect(transformed).toEqual({
        deviceId: 'device-valid-001',
        platform: 'web',
        events: [
          {
            eventType: 'screen_view',
            featureKey: 'bible_reader',
            durationMs: 5000,
          },
        ],
      });
    });

    it('rejects batches with more than 50 events', async () => {
      const events = Array.from({ length: 51 }, () => ({
        eventType: 'screen_view',
        featureKey: 'video_feed',
      }));

      await expect(
        pipe.transform(
          {
            deviceId: 'device-valid-001',
            platform: 'android',
            events,
          },
          { type: 'body', metatype: IngestAnalyticsBatchDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects negative durationMs', async () => {
      await expect(
        pipe.transform(
          {
            deviceId: 'device-valid-001',
            platform: 'android',
            events: [
              {
                eventType: 'feature_action',
                featureKey: 'video_player',
                durationMs: -1,
              },
            ],
          },
          { type: 'body', metatype: IngestAnalyticsBatchDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('accepts vector_search, llm_call, and backend platform in DTO validation', async () => {
      const transformed = await pipe.transform(
        {
          deviceId: 'backend-worker-1',
          platform: 'backend',
          events: [
            {
              eventType: 'vector_search',
              featureKey: 'video_search',
              durationMs: 95,
              metadata: { source: 'video_vector', resultCount: 3 },
            },
            {
              eventType: 'llm_call',
              featureKey: 'sermon_rag',
              actionName: 'cache_hit',
              durationMs: 2,
              metadata: { model: 'gemini-2.5-flash-lite', status: 'cache_hit' },
            },
          ],
        },
        { type: 'body', metatype: IngestAnalyticsBatchDto },
      );

      expect(transformed.platform).toBe('backend');
      expect(transformed.events).toHaveLength(2);
    });

    it('rejects invalid eventType', async () => {
      await expect(
        pipe.transform(
          {
            deviceId: 'device-valid-001',
            platform: 'ios',
            events: [
              {
                eventType: 'not_a_real_event',
                featureKey: 'bible_reader',
              },
            ],
          },
          { type: 'body', metatype: IngestAnalyticsBatchDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('AnalyticsRollupService', () => {
    it('upserts per-platform and all rows with accurate repeat7dActors', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T15:00:00.000Z'));

      const day10 = new Date('2026-12-10T10:00:00.000Z');
      const day13 = new Date('2026-12-13T10:00:00.000Z');
      const day14a = new Date('2026-12-14T08:00:00.000Z');
      const day14b = new Date('2026-12-14T09:00:00.000Z');

      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        // actor A on android on Dec 10 and Dec 14 => repeat7dActors = 1 on Dec 14
        {
          actorId: 'u:a',
          platform: 'android',
          featureKey: 'bible_reader',
          durationMs: 1000,
          createdAt: day10,
        },
        {
          actorId: 'u:a',
          platform: 'android',
          featureKey: 'bible_reader',
          durationMs: 3000,
          createdAt: day14a,
        },
        // actor B on web on Dec 13 and Dec 14 => repeat7dActors = 1 on web Dec 14, 0 on Dec 13
        {
          actorId: 'd:b',
          platform: 'web',
          featureKey: 'bible_reader',
          durationMs: 2000,
          createdAt: day13,
        },
        {
          actorId: 'd:b',
          platform: 'web',
          featureKey: 'bible_reader',
          durationMs: 4000,
          createdAt: day14b,
        },
        // actor C on android only Dec 14 => not repeat
        {
          actorId: 'd:c',
          platform: 'android',
          featureKey: 'bible_reader',
          durationMs: 1000,
          createdAt: day14b,
        },
      ]);

      const res = await rollupService.runRollup(2);

      // Dec 13: web + all (2 rows)
      // Dec 14: android + web + all (3 rows)
      // Dec 10 is outside the 2-day upsert target window (only used for repeat7d)
      expect(res).toEqual({ daysProcessed: 2, rowsUpserted: 5 });
      expect(mockPrisma.featureUsageDaily.upsert).toHaveBeenCalledTimes(5);

      const upsertCalls = mockPrisma.featureUsageDaily.upsert.mock.calls.map(
        (c) => c[0].create,
      );

      expect(upsertCalls).toEqual(
        expect.arrayContaining([
          {
            date: '2026-12-13',
            platform: 'web',
            featureKey: 'bible_reader',
            uniqueActors: 1,
            totalEvents: 1,
            totalDurationMs: 2000n,
            avgDurationMs: 2000,
            repeat7dActors: 0,
          },
          {
            date: '2026-12-13',
            platform: 'all',
            featureKey: 'bible_reader',
            uniqueActors: 1,
            totalEvents: 1,
            totalDurationMs: 2000n,
            avgDurationMs: 2000,
            repeat7dActors: 0,
          },
          {
            date: '2026-12-14',
            platform: 'android',
            featureKey: 'bible_reader',
            uniqueActors: 2,
            totalEvents: 2,
            totalDurationMs: 4000n,
            avgDurationMs: 2000,
            repeat7dActors: 1,
          },
          {
            date: '2026-12-14',
            platform: 'web',
            featureKey: 'bible_reader',
            uniqueActors: 1,
            totalEvents: 1,
            totalDurationMs: 4000n,
            avgDurationMs: 4000,
            repeat7dActors: 1,
          },
          {
            date: '2026-12-14',
            platform: 'all',
            featureKey: 'bible_reader',
            uniqueActors: 3,
            totalEvents: 3,
            totalDurationMs: 8000n,
            avgDurationMs: 2667,
            repeat7dActors: 2,
          },
        ]),
      );
    });

    it('deletes AnalyticsEvent rows older than 90 days in handleRetentionCleanup', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T03:00:00.000Z'));
      mockPrisma.analyticsEvent.deleteMany.mockResolvedValueOnce({ count: 17 });

      const deleted = await rollupService.handleRetentionCleanup();

      expect(deleted).toBe(17);
      const expectedCutoff = new Date(
        new Date('2026-12-14T03:00:00.000Z').getTime() - 90 * 24 * 60 * 60 * 1000,
      );
      expect(mockPrisma.analyticsEvent.deleteMany).toHaveBeenCalledWith({
        where: { createdAt: { lt: expectedCutoff } },
      });
    });
  });
});
