import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CurrentUser } from '../../guards/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { AdminAnalyticsService } from './admin-analytics.service';
import { DiscoveryService } from './discovery.service';
import { NudgeFeedbackDto, RecommendationQueryDto } from './dto/discovery.dto';

interface MockPrisma {
  userFeatureSummary: {
    findMany: jest.Mock;
    upsert: jest.Mock;
  };
  discoveryNudgeEvent: {
    findFirst: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  analyticsEvent: {
    findMany: jest.Mock;
  };
}

function createMockPrisma(): MockPrisma {
  return {
    userFeatureSummary: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue({}),
    },
    discoveryNudgeEvent: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'nudge-row-1' }),
      update: jest.fn().mockResolvedValue({ id: 'nudge-row-1' }),
    },
    analyticsEvent: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

describe('DiscoveryService', () => {
  let mockPrisma: MockPrisma;
  let mockAdminAnalytics: { getHiddenGems: jest.Mock };
  let service: DiscoveryService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma = createMockPrisma();
    mockAdminAnalytics = {
      getHiddenGems: jest.fn().mockResolvedValue({
        days: 30,
        platform: 'all',
        generatedAt: '2026-12-14T12:00:00.000Z',
        totalActiveActors: 0,
        gems: [],
      }),
    };
    service = new DiscoveryService(
      mockPrisma as unknown as PrismaService,
      mockAdminAnalytics as unknown as AdminAnalyticsService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('contextual search trigger on Android returns sermon_rag with /sermon-chat and contextual_search', async () => {
    // 'd:dev-1' deterministically resolves to 'treatment'
    expect(service.resolveCohort('d:dev-1')).toBe('treatment');

    mockPrisma.userFeatureSummary.findMany.mockResolvedValueOnce([
      {
        featureKey: 'video_search',
        totalEvents: 5,
        totalDurationMs: 0n,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
    ]);

    const res = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'android',
      surface: 'feed',
    });

    expect(res.cohort).toBe('treatment');
    expect(res.recommendations).toHaveLength(1);
    expect(res.recommendations[0]).toMatchObject({
      featureKey: 'sermon_rag',
      targetRoute: '/sermon-chat',
      triggerReason: 'contextual_search',
      cohort: 'treatment',
    });
    expect(res.recommendations[0].nudgeId).toBeTruthy();
  });

  it('web platform NEVER returns mobile-only features (sermon_rag, watch_plans, downloads, saved_scriptures)', async () => {
    // Even with heavy search & video playback AND hidden gems returning mobile-only features,
    // web must filter all 4 mobile-only features out.
    mockPrisma.userFeatureSummary.findMany.mockResolvedValueOnce([
      {
        featureKey: 'video_search',
        totalEvents: 10,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
      {
        featureKey: 'video_player',
        totalEvents: 4,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
    ]);

    mockAdminAnalytics.getHiddenGems.mockResolvedValueOnce({
      days: 30,
      platform: 'web',
      generatedAt: '2026-12-14T12:00:00.000Z',
      totalActiveActors: 50,
      gems: [
        { featureKey: 'sermon_rag', hiddenGemScore: 95 },
        { featureKey: 'watch_plans', hiddenGemScore: 90 },
        { featureKey: 'downloads', hiddenGemScore: 85 },
        { featureKey: 'saved_scriptures', hiddenGemScore: 80 },
        { featureKey: 'books', hiddenGemScore: 70 },
      ],
    });

    const res = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'web',
      surface: 'profile',
    });

    expect(res.cohort).toBe('treatment');
    expect(res.recommendations).toHaveLength(1);
    const mobileOnlyKeys = new Set([
      'sermon_rag',
      'watch_plans',
      'downloads',
      'saved_scriptures',
    ]);
    for (const rec of res.recommendations) {
      expect(mobileOnlyKeys.has(rec.featureKey)).toBe(false);
    }
    expect(res.recommendations[0]).toMatchObject({
      featureKey: 'books',
      targetRoute: '/books',
      triggerReason: 'hidden_gem',
      hiddenGemScore: 70,
    });
  });

  it('14-day dismissal cooldown excludes dismissed feature after global 3-day cooldown expires', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

    mockPrisma.userFeatureSummary.findMany.mockResolvedValueOnce([
      {
        featureKey: 'video_search',
        totalEvents: 5,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
      {
        // Dismissed 4 days ago (2026-12-10), so global 3-day cooldown passed,
        // while 14-day per-feature cooldown remains active until 2026-12-24.
        featureKey: 'sermon_rag',
        totalEvents: 0,
        dismissedUntil: new Date('2026-12-24T12:00:00.000Z'),
        lastNudgeShownAt: null,
      },
    ]);

    const res = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'android',
      surface: 'feed',
    });

    expect(res.recommendations).toHaveLength(1);
    expect(res.recommendations[0].featureKey).not.toBe('sermon_rag');
    expect(res.recommendations[0]).toMatchObject({
      featureKey: 'audio_sermons',
      triggerReason: 'curated_starter',
    });
  });

  it('unions guest + signed-in usage and enforces global 24-hour shown cap across rows', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));
    const user: CurrentUser = {
      userId: 'user-99',
      email: 'reader@example.com',
      role: 'USER',
    };

    mockPrisma.userFeatureSummary.findMany.mockResolvedValueOnce([
      // Guest device row
      {
        featureKey: 'video_search',
        totalEvents: 5,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
      // Signed-in row showing sermon_rag was nudged 2 hours ago
      {
        featureKey: 'sermon_rag',
        totalEvents: 0,
        dismissedUntil: null,
        lastNudgeShownAt: new Date('2026-12-14T10:00:00.000Z'),
      },
    ]);

    const res = await service.getRecommendations(
      { deviceId: 'dev-1', platform: 'android', surface: 'feed' },
      user,
    );

    expect(mockPrisma.userFeatureSummary.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { OR: [{ actorId: 'u:user-99' }, { deviceId: 'dev-1' }] },
      }),
    );
    expect(res.recommendations).toEqual([]);
  });

  it('returns [] when total actor events < 5 (minimum engagement threshold)', async () => {
    mockPrisma.userFeatureSummary.findMany.mockResolvedValueOnce([
      {
        featureKey: 'video_search',
        totalEvents: 4,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
    ]);

    const res = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'android',
      surface: 'feed',
    });

    expect(res).toEqual({ cohort: 'treatment', recommendations: [] });
  });

  it('global 3-day dismiss cooldown suppresses ALL other features', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

    mockPrisma.userFeatureSummary.findMany.mockResolvedValueOnce([
      {
        featureKey: 'video_search',
        totalEvents: 6,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
      {
        // Dismissed 1 day ago (2026-12-13 => dismissedUntil = 2026-12-27)
        featureKey: 'books',
        totalEvents: 0,
        dismissedUntil: new Date('2026-12-27T12:00:00.000Z'),
        lastNudgeShownAt: null,
      },
    ]);

    const res = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'android',
      surface: 'profile',
    });

    expect(res).toEqual({ cohort: 'treatment', recommendations: [] });
  });

  it('global 24-hour shown cap suppresses ALL other features', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

    mockPrisma.userFeatureSummary.findMany.mockResolvedValueOnce([
      {
        featureKey: 'video_search',
        totalEvents: 6,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
      {
        featureKey: 'audio_sermons',
        totalEvents: 0,
        dismissedUntil: null,
        lastNudgeShownAt: new Date('2026-12-14T01:00:00.000Z'),
      },
    ]);

    const res = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'android',
      surface: 'feed',
    });

    expect(res).toEqual({ cohort: 'treatment', recommendations: [] });
  });

  it('setting:defaultPage triggers for heavy bible_reader user with /settings?tab=app on Android and /settings on Web', async () => {
    mockPrisma.userFeatureSummary.findMany.mockResolvedValue([
      {
        featureKey: 'bible_reader',
        totalEvents: 8,
        totalDurationMs: 60000n,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
      {
        // Already uses bible_study so contextual_bible does not preempt setting nudge
        featureKey: 'bible_study',
        totalEvents: 2,
        totalDurationMs: 10000n,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
    ]);

    const androidRes = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'android',
      surface: 'feed',
    });

    expect(androidRes.recommendations).toHaveLength(1);
    expect(androidRes.recommendations[0]).toMatchObject({
      featureKey: 'setting:defaultPage',
      title: 'Open Straight to Bible Reader',
      subtitle:
        'Most of your time is spent in Bible Reader. Set it as your default landing page.',
      ctaLabel: 'Set Default Page',
      targetRoute: '/settings?tab=app',
      iconName: 'home',
      triggerReason: 'contextual_setting',
    });

    const webRes = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'web',
      surface: 'feed',
    });

    expect(webRes.recommendations).toHaveLength(1);
    expect(webRes.recommendations[0]).toMatchObject({
      featureKey: 'setting:defaultPage',
      targetRoute: '/settings',
      triggerReason: 'contextual_setting',
    });
  });

  it('setting:isAmoled triggers for heavy reader who has not enabled AMOLED, and does NOT trigger if already enabled', async () => {
    mockPrisma.userFeatureSummary.findMany.mockResolvedValue([
      {
        featureKey: 'books',
        totalEvents: 6,
        totalDurationMs: 60000n,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
    ]);

    // Not enabled yet => triggers setting:isAmoled
    mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([]);

    const eligibleRes = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'android',
      surface: 'feed',
    });

    expect(eligibleRes.recommendations).toHaveLength(1);
    expect(eligibleRes.recommendations[0]).toMatchObject({
      featureKey: 'setting:isAmoled',
      title: 'Try Pure OLED Black Mode',
      targetRoute: '/settings?tab=appearance',
      iconName: 'dark_mode',
      triggerReason: 'contextual_setting',
    });

    // Already enabled (isDefaultValue: false) => suppressed
    mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
      { settingKey: 'isAmoled', settingValue: 'true', isDefaultValue: false },
    ]);

    const alreadyEnabledRes = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'android',
      surface: 'feed',
    });

    expect(alreadyEnabledRes.recommendations).toHaveLength(1);
    expect(alreadyEnabledRes.recommendations[0].featureKey).not.toBe('setting:isAmoled');
  });

  it('setting:readerFontSize triggers when reading dwell >= 120s and typography is not customized', async () => {
    mockPrisma.userFeatureSummary.findMany.mockResolvedValue([
      {
        featureKey: 'books',
        totalEvents: 5,
        totalDurationMs: 750000n, // 150s avg dwell >= 120s
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
    ]);
    // AMOLED already customized, so setting:readerFontSize is evaluated next
    mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
      { settingKey: 'isAmoled', settingValue: 'true', isDefaultValue: false },
    ]);

    const res = await service.getRecommendations({
      deviceId: 'dev-1',
      platform: 'android',
      surface: 'feed',
    });

    expect(res.recommendations).toHaveLength(1);
    expect(res.recommendations[0]).toMatchObject({
      featureKey: 'setting:readerFontSize',
      targetRoute: '/settings?tab=appearance',
      iconName: 'text_fields',
      triggerReason: 'contextual_setting',
    });
  });

  it('deterministic holdout actor returns recommendations: [] and logs a holdout DiscoveryNudgeEvent', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

    // 'd:dev-4' deterministically hashes to 'holdout'
    expect(service.resolveCohort('d:dev-4')).toBe('holdout');

    mockPrisma.userFeatureSummary.findMany.mockResolvedValueOnce([
      {
        featureKey: 'video_search',
        totalEvents: 5,
        dismissedUntil: null,
        lastNudgeShownAt: null,
      },
    ]);

    const res = await service.getRecommendations({
      deviceId: 'dev-4',
      platform: 'android',
      surface: 'feed',
    });

    expect(res).toEqual({
      cohort: 'holdout',
      recommendations: [],
    });
    expect(mockPrisma.discoveryNudgeEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 'd:dev-4',
        userId: null,
        deviceId: 'dev-4',
        platform: 'android',
        featureKey: 'sermon_rag',
        triggerReason: 'contextual_search',
        cohort: 'holdout',
        status: 'shown',
        shownAt: new Date('2026-12-14T12:00:00.000Z'),
      }),
    });
  });

  it('recordNudgeFeedback("dismissed") sets dismissedUntil 14 days in the future', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

    const res = await service.recordNudgeFeedback({
      nudgeId: 'nudge-abc-123',
      deviceId: 'dev-1',
      platform: 'android',
      featureKey: 'sermon_rag',
      action: 'dismissed',
      triggerReason: 'contextual_search',
      cohort: 'treatment',
    });

    const expectedDismissedUntil = new Date('2026-12-28T12:00:00.000Z');

    expect(res).toEqual({
      status: 'ok',
      nudgeId: 'nudge-abc-123',
      action: 'dismissed',
    });
    expect(mockPrisma.discoveryNudgeEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        nudgeId: 'nudge-abc-123',
        actorId: 'd:dev-1',
        featureKey: 'sermon_rag',
        status: 'dismissed',
        dismissedAt: new Date('2026-12-14T12:00:00.000Z'),
      }),
    });
    expect(mockPrisma.userFeatureSummary.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          actorId_featureKey: { actorId: 'd:dev-1', featureKey: 'sermon_rag' },
        },
        create: expect.objectContaining({
          totalEvents: 0,
          dismissedUntil: expectedDismissedUntil,
        }),
        update: expect.objectContaining({
          dismissedUntil: expectedDismissedUntil,
        }),
      }),
    );
  });

  it('recordNudgeFeedback("shown") and ("clicked") update existing nudge and UserFeatureSummary', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

    mockPrisma.discoveryNudgeEvent.findFirst.mockResolvedValueOnce({
      id: 'row-existing-1',
      nudgeId: 'nudge-xyz',
      status: 'shown',
    });

    await service.recordNudgeFeedback({
      nudgeId: 'nudge-xyz',
      deviceId: 'dev-1',
      platform: 'ios',
      featureKey: 'audio_sermons',
      action: 'clicked',
    });

    expect(mockPrisma.discoveryNudgeEvent.update).toHaveBeenCalledWith({
      where: { id: 'row-existing-1' },
      data: {
        status: 'clicked',
        clickedAt: new Date('2026-12-14T12:00:00.000Z'),
      },
    });
    expect(mockPrisma.userFeatureSummary.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          lastNudgeClickedAt: new Date('2026-12-14T12:00:00.000Z'),
        }),
      }),
    );
  });

  describe('DTO validation', () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });

    it('validates RecommendationQueryDto and NudgeFeedbackDto', async () => {
      const query = await pipe.transform(
        { deviceId: 'dev-1234', platform: 'web', surface: 'profile' },
        { type: 'query', metatype: RecommendationQueryDto },
      );
      expect(query).toEqual({
        deviceId: 'dev-1234',
        platform: 'web',
        surface: 'profile',
      });

      await expect(
        pipe.transform(
          { deviceId: 'ab', platform: 'android' },
          { type: 'query', metatype: RecommendationQueryDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            nudgeId: 'n-1',
            deviceId: 'dev-1234',
            platform: 'android',
            featureKey: 'sermon_rag',
            action: 'invalid_action',
          },
          { type: 'body', metatype: NudgeFeedbackDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
