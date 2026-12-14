import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { CurrentUser } from '../../guards/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { AdminAnalyticsService } from './admin-analytics.service';
import {
  AnalyticsPlatform,
  FEATURE_CATALOG,
  FeatureCatalogEntry,
  normalizeFeatureKey,
  SETTING_NUDGE_CATALOG,
  SettingNudgeEntry,
} from './analytics.catalog';
import { formatUtcDate } from './analytics.service';
import {
  DiscoveryCohort,
  NudgeFeedbackAction,
  NudgeFeedbackDto,
  RecommendationQueryDto,
} from './dto/discovery.dto';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MIN_ENGAGEMENT_EVENTS = 5;
const GLOBAL_DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;
const GLOBAL_SHOWN_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const PER_FEATURE_DISMISS_DAYS = 14;
const HIDDEN_GEM_LOOKBACK_DAYS = 30;
const READER_DWELL_THRESHOLD_MS = 120_000;

const CORE_PASSIVE_FEATURE_KEYS = new Set<string>([
  'video_feed',
  'video_player',
  'settings',
  'history',
]);

const CURATED_STARTER_KEYS = [
  'audio_sermons',
  'bible_study',
  'sermon_rag',
  'words_feed',
  'books',
] as const;

const DEFAULT_PAGE_TARGET_KEYS = ['bible_reader', 'audio_sermons', 'shorts'] as const;

const CATALOG_BY_KEY = new Map<string, FeatureCatalogEntry>(
  FEATURE_CATALOG.map((entry) => [entry.key, entry]),
);

const SETTING_NUDGE_BY_KEY = new Map<string, SettingNudgeEntry>(
  SETTING_NUDGE_CATALOG.map((entry) => [entry.featureKey, entry]),
);

export interface FeatureRecommendation {
  nudgeId: string;
  featureKey: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetRoute: string;
  iconName: string;
  triggerReason: string;
  cohort: DiscoveryCohort;
  hiddenGemScore: number;
}

export interface RecommendationsResponse {
  cohort: DiscoveryCohort;
  recommendations: FeatureRecommendation[];
}

export interface NudgeFeedbackResponse {
  status: 'ok';
  nudgeId: string;
  action: NudgeFeedbackAction;
}

interface ActorFeatureUsage {
  totalEvents: number;
  totalDurationMs: number;
  dismissedUntil: Date | null;
  lastNudgeShownAt: Date | null;
}

interface CandidateRecommendation {
  featureKey: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetRoute: string;
  iconName: string;
  triggerReason: string;
  hiddenGemScore: number;
}

function maxDate(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() >= b.getTime() ? a : b;
}

@Injectable()
export class DiscoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly adminAnalyticsService: AdminAnalyticsService,
  ) {}

  /** Deterministically assigns 10% of actors to the holdout cohort using SHA-256. */
  resolveCohort(actorId: string): DiscoveryCohort {
    const digest = createHash('sha256').update(actorId).digest();
    return digest.readUInt32BE(0) % 10 === 0 ? 'holdout' : 'treatment';
  }

  /** Returns personalized, platform-filtered feature discovery recommendations for an actor. */
  async getRecommendations(
    query: RecommendationQueryDto,
    user?: CurrentUser,
  ): Promise<RecommendationsResponse> {
    const now = new Date();
    const actorId = user?.userId ? `u:${user.userId}` : `d:${query.deviceId}`;
    const userId = user?.userId ?? null;
    const platform: AnalyticsPlatform = query.platform ?? 'unknown';
    const cohort = this.resolveCohort(actorId);
    const limit = 1;

    const summaries = await this.prisma.userFeatureSummary.findMany({
      where: {
        OR: [{ actorId }, { deviceId: query.deviceId }],
      },
      select: {
        featureKey: true,
        totalEvents: true,
        totalDurationMs: true,
        dismissedUntil: true,
        lastNudgeShownAt: true,
      },
    });

    const usageMap = new Map<string, ActorFeatureUsage>();
    let totalActorEvents = 0;
    let latestGlobalShownAt: Date | null = null;
    let latestGlobalDismissedAt: Date | null = null;

    for (const row of summaries) {
      const rowEvents = row.totalEvents ?? 0;
      const rowDurationMs =
        typeof row.totalDurationMs === 'bigint'
          ? Number(row.totalDurationMs)
          : (row.totalDurationMs ?? 0);
      const dismissedUntil = row.dismissedUntil ?? null;
      const lastNudgeShownAt = row.lastNudgeShownAt ?? null;

      totalActorEvents += rowEvents;
      latestGlobalShownAt = maxDate(latestGlobalShownAt, lastNudgeShownAt);
      if (dismissedUntil) {
        const dismissedAt = new Date(
          dismissedUntil.getTime() - PER_FEATURE_DISMISS_DAYS * MS_PER_DAY,
        );
        latestGlobalDismissedAt = maxDate(latestGlobalDismissedAt, dismissedAt);
      }

      const existing = usageMap.get(row.featureKey);
      if (!existing) {
        usageMap.set(row.featureKey, {
          totalEvents: rowEvents,
          totalDurationMs: rowDurationMs,
          dismissedUntil,
          lastNudgeShownAt,
        });
      } else {
        existing.totalEvents += rowEvents;
        existing.totalDurationMs += rowDurationMs;
        existing.dismissedUntil = maxDate(existing.dismissedUntil, dismissedUntil);
        existing.lastNudgeShownAt = maxDate(existing.lastNudgeShownAt, lastNudgeShownAt);
      }
    }

    // Early-exit guardrails
    if (totalActorEvents < MIN_ENGAGEMENT_EVENTS) {
      return { cohort, recommendations: [] };
    }
    if (
      latestGlobalDismissedAt &&
      now.getTime() - latestGlobalDismissedAt.getTime() < GLOBAL_DISMISS_COOLDOWN_MS
    ) {
      return { cohort, recommendations: [] };
    }
    if (
      latestGlobalShownAt &&
      now.getTime() - latestGlobalShownAt.getTime() <= GLOBAL_SHOWN_COOLDOWN_MS
    ) {
      return { cohort, recommendations: [] };
    }

    const isEligible = (featureKey: string): boolean => {
      const entry = CATALOG_BY_KEY.get(featureKey);
      if (!entry) return false;
      if (platform !== 'unknown' && !entry.platforms.includes(platform)) return false;
      if (platform === 'web' && !entry.webRoute) return false;
      if (CORE_PASSIVE_FEATURE_KEYS.has(featureKey)) return false;

      const usage = usageMap.get(featureKey);
      if (usage && usage.totalEvents > 0) return false;
      if (usage?.dismissedUntil && usage.dismissedUntil.getTime() > now.getTime()) {
        return false;
      }
      if (
        usage?.lastNudgeShownAt &&
        now.getTime() - usage.lastNudgeShownAt.getTime() <= MS_PER_DAY
      ) {
        return false;
      }
      return true;
    };

    const candidates: CandidateRecommendation[] = [];
    const selectedKeys = new Set<string>();

    const addCandidate = (
      featureKey: string,
      triggerReason: string,
      hiddenGemScore = 0,
    ) => {
      if (selectedKeys.has(featureKey)) return;
      if (!isEligible(featureKey)) return;
      const entry = CATALOG_BY_KEY.get(featureKey);
      if (!entry) return;
      selectedKeys.add(featureKey);
      candidates.push({
        featureKey: entry.key,
        title: entry.defaultTitle,
        subtitle: entry.defaultSubtitle,
        ctaLabel: entry.defaultCta,
        targetRoute:
          platform === 'web'
            ? (entry.webRoute ?? entry.mobileRoute)
            : entry.mobileRoute,
        iconName: entry.iconName,
        triggerReason,
        hiddenGemScore,
      });
    };

    const videoSearchEvents = usageMap.get('video_search')?.totalEvents ?? 0;
    const videoPlayerEvents = usageMap.get('video_player')?.totalEvents ?? 0;
    const bibleReaderEvents = usageMap.get('bible_reader')?.totalEvents ?? 0;

    if (videoSearchEvents >= 3) {
      addCandidate('sermon_rag', 'contextual_search');
    }
    if (videoPlayerEvents >= 5) {
      addCandidate('audio_sermons', 'contextual_video');
    }
    if (videoPlayerEvents >= 3) {
      addCandidate('watch_plans', 'contextual_video');
    }
    if (bibleReaderEvents >= 3) {
      addCandidate('bible_study', 'contextual_bible');
    }

    // Contextual Setting Nudges (after contextual feature nudges, before Hidden Gems)
    if (candidates.length < limit) {
      const settingEvents =
        (await this.prisma.analyticsEvent?.findMany?.({
          where: {
            OR: [{ actorId }, { deviceId: query.deviceId }],
            eventType: 'setting_change',
            settingKey: {
              in: ['defaultPage', 'isAmoled', 'readerFontSize', 'readerFontFamily'],
            },
          },
          select: {
            settingKey: true,
            settingValue: true,
            isDefaultValue: true,
          },
        })) ?? [];

      const customizedSettings = new Set<string>();
      for (const evt of settingEvents) {
        if (evt.settingKey && evt.isDefaultValue === false) {
          customizedSettings.add(evt.settingKey);
        }
      }

      const isSettingNudgeEligible = (
        featureKey: string,
        settingKeysToCheck: string[],
      ): boolean => {
        const dismissedUntil = usageMap.get(featureKey)?.dismissedUntil;
        if (dismissedUntil && dismissedUntil.getTime() > now.getTime()) {
          return false;
        }
        if (settingKeysToCheck.some((key) => customizedSettings.has(key))) {
          return false;
        }
        return true;
      };

      const addSettingCandidate = (
        entry: SettingNudgeEntry,
        overrides?: { title?: string; subtitle?: string },
      ) => {
        if (selectedKeys.has(entry.featureKey)) return;
        selectedKeys.add(entry.featureKey);
        candidates.push({
          featureKey: entry.featureKey,
          title: overrides?.title ?? entry.defaultTitle,
          subtitle: overrides?.subtitle ?? entry.defaultSubtitle,
          ctaLabel: entry.defaultCta,
          targetRoute: platform === 'web' ? entry.webRoute : entry.mobileRoute,
          iconName: entry.iconName,
          triggerReason: 'contextual_setting',
          hiddenGemScore: 0,
        });
      };

      const defaultPageEntry = SETTING_NUDGE_BY_KEY.get('setting:defaultPage');
      if (
        defaultPageEntry &&
        isSettingNudgeEligible('setting:defaultPage', ['defaultPage'])
      ) {
        let topFeatureKey: string | null = null;
        let topFeatureEvents = 0;
        for (const targetKey of DEFAULT_PAGE_TARGET_KEYS) {
          const events = usageMap.get(targetKey)?.totalEvents ?? 0;
          if (
            events >= 5 &&
            events / totalActorEvents >= 0.5 &&
            events > topFeatureEvents
          ) {
            topFeatureKey = targetKey;
            topFeatureEvents = events;
          }
        }
        if (topFeatureKey) {
          const topLabel = CATALOG_BY_KEY.get(topFeatureKey)?.label ?? topFeatureKey;
          addSettingCandidate(defaultPageEntry, {
            title: `Open Straight to ${topLabel}`,
            subtitle: `Most of your time is spent in ${topLabel}. Set it as your default landing page.`,
          });
        }
      }

      const booksEvents = usageMap.get('books')?.totalEvents ?? 0;
      const readingEvents = bibleReaderEvents + booksEvents;

      const amoledEntry = SETTING_NUDGE_BY_KEY.get('setting:isAmoled');
      if (
        candidates.length < limit &&
        amoledEntry &&
        isSettingNudgeEligible('setting:isAmoled', ['isAmoled']) &&
        readingEvents >= 5
      ) {
        addSettingCandidate(amoledEntry);
      }

      const readerFontEntry = SETTING_NUDGE_BY_KEY.get('setting:readerFontSize');
      const readingDurationMs =
        (usageMap.get('bible_reader')?.totalDurationMs ?? 0) +
        (usageMap.get('books')?.totalDurationMs ?? 0);
      if (
        candidates.length < limit &&
        readerFontEntry &&
        isSettingNudgeEligible('setting:readerFontSize', [
          'readerFontSize',
          'readerFontFamily',
        ]) &&
        readingEvents >= 5 &&
        readingDurationMs / readingEvents >= READER_DWELL_THRESHOLD_MS
      ) {
        addSettingCandidate(readerFontEntry);
      }
    }

    if (candidates.length < limit) {
      const hiddenGems = await this.adminAnalyticsService.getHiddenGems(
        HIDDEN_GEM_LOOKBACK_DAYS,
        platform === 'unknown' ? 'all' : platform,
      );
      for (const gem of hiddenGems.gems) {
        if (candidates.length >= limit) break;
        addCandidate(gem.featureKey, 'hidden_gem', gem.hiddenGemScore);
      }
    }

    if (candidates.length === 0) {
      for (const starterKey of CURATED_STARTER_KEYS) {
        if (candidates.length >= 1) break;
        addCandidate(starterKey, 'curated_starter');
      }
    }

    const topCandidates = candidates.slice(0, limit);

    if (cohort === 'holdout') {
      const top = topCandidates[0];
      if (top) {
        const since24h = new Date(now.getTime() - MS_PER_DAY);
        const existingHoldout = await this.prisma.discoveryNudgeEvent.findFirst({
          where: {
            actorId,
            featureKey: top.featureKey,
            cohort: 'holdout',
            shownAt: { gte: since24h },
          },
          select: { id: true },
        });
        if (!existingHoldout) {
          await this.prisma.discoveryNudgeEvent.create({
            data: {
              nudgeId: randomUUID(),
              actorId,
              userId,
              deviceId: query.deviceId,
              platform,
              featureKey: top.featureKey,
              triggerReason: top.triggerReason,
              cohort: 'holdout',
              status: 'shown',
              shownAt: now,
            },
          });
        }
      }
      return { cohort: 'holdout', recommendations: [] };
    }

    const recommendations: FeatureRecommendation[] = topCandidates.map((candidate) => ({
      nudgeId: randomUUID(),
      featureKey: candidate.featureKey,
      title: candidate.title,
      subtitle: candidate.subtitle,
      ctaLabel: candidate.ctaLabel,
      targetRoute: candidate.targetRoute,
      iconName: candidate.iconName,
      triggerReason: candidate.triggerReason,
      cohort: 'treatment',
      hiddenGemScore: candidate.hiddenGemScore,
    }));

    return { cohort: 'treatment', recommendations };
  }

  /** Records nudge lifecycle feedback and updates UserFeatureSummary cooldown/click state. */
  async recordNudgeFeedback(
    dto: NudgeFeedbackDto,
    user?: CurrentUser,
  ): Promise<NudgeFeedbackResponse> {
    const now = new Date();
    const todayUtc = formatUtcDate(now);
    const actorId = user?.userId ? `u:${user.userId}` : `d:${dto.deviceId}`;
    const userId = user?.userId ?? null;
    const trimmedKey = typeof dto.featureKey === 'string' ? dto.featureKey.trim() : '';
    const featureKey = SETTING_NUDGE_BY_KEY.has(trimmedKey)
      ? trimmedKey
      : normalizeFeatureKey(dto.featureKey);
    const cohort = dto.cohort ?? this.resolveCohort(actorId);

    const existing = await this.prisma.discoveryNudgeEvent.findFirst({
      where: { nudgeId: dto.nudgeId },
    });

    if (existing) {
      const updateData: {
        status?: string;
        shownAt?: Date;
        clickedAt?: Date;
        dismissedAt?: Date;
      } = {};

      if (dto.action === 'shown') {
        updateData.shownAt = now;
        if (existing.status !== 'clicked' && existing.status !== 'dismissed' && existing.status !== 'converted') {
          updateData.status = 'shown';
        }
      } else if (dto.action === 'clicked') {
        updateData.status = existing.status === 'converted' ? 'converted' : 'clicked';
        updateData.clickedAt = now;
      } else if (dto.action === 'dismissed') {
        updateData.status = 'dismissed';
        updateData.dismissedAt = now;
      }

      await this.prisma.discoveryNudgeEvent.update({
        where: { id: existing.id },
        data: updateData,
      });
    } else {
      await this.prisma.discoveryNudgeEvent.create({
        data: {
          nudgeId: dto.nudgeId,
          actorId,
          userId,
          deviceId: dto.deviceId,
          platform: dto.platform,
          featureKey,
          triggerReason: dto.triggerReason ?? 'manual',
          cohort,
          status: dto.action,
          shownAt: now,
          clickedAt: dto.action === 'clicked' ? now : null,
          dismissedAt: dto.action === 'dismissed' ? now : null,
        },
      });
    }

    const summaryPatch: {
      lastNudgeShownAt?: Date;
      lastNudgeClickedAt?: Date;
      dismissedUntil?: Date;
    } = {};

    if (dto.action === 'shown') {
      summaryPatch.lastNudgeShownAt = now;
    } else if (dto.action === 'clicked') {
      summaryPatch.lastNudgeClickedAt = now;
    } else if (dto.action === 'dismissed') {
      summaryPatch.dismissedUntil = new Date(
        now.getTime() + PER_FEATURE_DISMISS_DAYS * MS_PER_DAY,
      );
    }

    await this.prisma.userFeatureSummary.upsert({
      where: { actorId_featureKey: { actorId, featureKey } },
      create: {
        actorId,
        userId,
        deviceId: dto.deviceId,
        featureKey,
        platform: dto.platform,
        totalEvents: 0,
        totalDurationMs: BigInt(0),
        activeDaysCount: 0,
        lastActiveDay: todayUtc,
        firstUsedAt: now,
        lastUsedAt: now,
        ...summaryPatch,
      },
      update: {
        ...(userId ? { userId } : {}),
        deviceId: dto.deviceId,
        platform: dto.platform,
        ...summaryPatch,
      },
    });

    return {
      status: 'ok',
      nudgeId: dto.nudgeId,
      action: dto.action,
    };
  }
}
