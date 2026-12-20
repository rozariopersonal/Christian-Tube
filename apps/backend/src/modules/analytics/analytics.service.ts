import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CurrentUser } from '../../guards/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import {
  AnalyticsPlatform,
  normalizeFeatureKey,
  SETTING_DEFAULTS,
} from './analytics.catalog';
import { IngestAnalyticsBatchDto, IngestEventItemDto } from './dto/ingest-analytics.dto';

import { OCCURRENCE_SOURCE, readClientOccurrence } from './analytics-event-time';

const REAL_USAGE_EVENT_TYPES = new Set(['screen_view', 'feature_action']);

export interface ServerAnalyticsEventInput {
  eventType: 'vector_search' | 'llm_call' | 'feature_action';
  featureKey: string;
  actionName?: string;
  durationMs?: number;
  metadata?: Record<string, unknown>;
  actorId?: string;
  deviceId?: string;
  platform?: AnalyticsPlatform;
}

/** Formats a Date as YYYY-MM-DD in UTC. */
export function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Resolves the canonical actor identifier (`u:<userId>` or `d:<deviceId>`). */
  resolveActorId(deviceId: string, user?: CurrentUser): string {
    return user?.userId ? `u:${user.userId}` : `d:${deviceId}`;
  }

  /** Records a server-side analytics event without blocking callers or throwing on failure. */
  recordServerEvent(input: ServerAnalyticsEventInput): void {
    try {
      const now = new Date();
      const deviceId = input.deviceId?.trim() || 'backend';
      const actorId =
        input.actorId?.trim() ||
        (input.deviceId?.trim() ? `d:${input.deviceId.trim()}` : 'system:backend');
      const userId = actorId.startsWith('u:') ? actorId.slice(2) : null;
      const platform = input.platform ?? 'backend';
      const featureKey = input.featureKey?.trim() || 'other';
      const durationMs =
        typeof input.durationMs === 'number' && Number.isFinite(input.durationMs)
          ? Math.max(0, Math.round(input.durationMs))
          : 0;

      const writePromise = this.prisma.analyticsEvent.create({
        data: {
          actorId,
          userId,
          deviceId,
          platform,
          eventType: input.eventType,
          featureKey,
          actionName: input.actionName ?? null,
          durationMs,
          ...(input.metadata !== undefined
            ? { metadata: input.metadata as Prisma.InputJsonValue }
            : {}),
          clientTimestamp: now,
        },
      });

      Promise.resolve(writePromise).catch((err: unknown) => {
        this.logger.warn(
          `Failed to record server analytics event (${input.eventType}/${featureKey}): ${
            (err as Error)?.message ?? String(err)
          }`,
        );
      });
    } catch (err: unknown) {
      this.logger.warn(
        `Failed to enqueue server analytics event (${input.eventType}/${input.featureKey}): ${
          (err as Error)?.message ?? String(err)
        }`,
      );
    }
  }

  /** Ingests a validated telemetry batch, updates feature summaries, and converts open nudges. */
  async ingestBatch(
    dto: IngestAnalyticsBatchDto,
    user?: CurrentUser,
  ): Promise<{ accepted: number; actorId: string }> {
    const now = new Date();
    const todayUtc = formatUtcDate(now);
    const actorId = this.resolveActorId(dto.deviceId, user);
    const userId = user?.userId ?? null;

    const usageByFeature = new Map<string, { count: number; durationMs: number }>();
    const adoptedSettingKeys = new Set<string>();

    const rows: Prisma.AnalyticsEventCreateManyInput[] = dto.events.map((item) => {
      const featureKey = normalizeFeatureKey(item.featureKey);
      const durationMs = item.durationMs ?? 0;
      const isDefaultValue = this.resolveIsDefaultValue(item);
      const occurrence = readClientOccurrence(item.clientTimestamp, now);

      if (REAL_USAGE_EVENT_TYPES.has(item.eventType)) {
        const current = usageByFeature.get(featureKey) ?? { count: 0, durationMs: 0 };
        current.count += 1;
        current.durationMs += durationMs;
        usageByFeature.set(featureKey, current);
      }

      if (
        item.eventType === 'setting_change' &&
        item.settingKey &&
        isDefaultValue === false
      ) {
        adoptedSettingKeys.add(item.settingKey);
      }

      return {
        actorId,
        userId,
        deviceId: dto.deviceId,
        platform: dto.platform,
        appVersion: item.appVersion?.trim() || dto.appVersion?.trim() || null,
        eventType: item.eventType,
        featureKey,
        actionName: item.actionName ?? null,
        screenName: item.screenName ?? null,
        route: item.route ?? null,
        settingKey: item.settingKey ?? null,
        settingValue: item.settingValue ?? null,
        previousValue: item.previousValue ?? null,
        isDefaultValue,
        durationMs,
        sessionId: item.sessionId ?? null,
        metadata: {
          ...item.metadata,
          [OCCURRENCE_SOURCE]: occurrence ? 'client' : 'receipt',
        } as Prisma.InputJsonValue,
        clientTimestamp: occurrence ?? now,
      };
    });

    await this.prisma.analyticsEvent.createMany({ data: rows });

    for (const [featureKey, stats] of usageByFeature.entries()) {
      await this.upsertFeatureSummary({
        actorId,
        userId,
        deviceId: dto.deviceId,
        platform: dto.platform,
        featureKey,
        count: stats.count,
        durationMs: stats.durationMs,
        todayUtc,
        now,
      });

      await this.prisma.discoveryNudgeEvent.updateMany({
        where: {
          actorId,
          featureKey,
          status: { in: ['shown', 'clicked'] },
          convertedAt: null,
        },
        data: {
          status: 'converted',
          convertedAt: now,
        },
      });
    }

    for (const settingKey of adoptedSettingKeys) {
      await this.prisma.discoveryNudgeEvent.updateMany({
        where: {
          actorId,
          featureKey: `setting:${settingKey}`,
          status: { in: ['shown', 'clicked'] },
          convertedAt: null,
        },
        data: {
          status: 'converted',
          convertedAt: now,
        },
      });
    }

    return { accepted: dto.events.length, actorId };
  }

  private resolveIsDefaultValue(item: IngestEventItemDto): boolean | null {
    if (item.isDefaultValue !== undefined) {
      return item.isDefaultValue;
    }
    if (
      item.eventType === 'setting_change' &&
      item.settingKey &&
      item.settingValue !== undefined &&
      Object.prototype.hasOwnProperty.call(SETTING_DEFAULTS, item.settingKey)
    ) {
      return SETTING_DEFAULTS[item.settingKey] === item.settingValue;
    }
    return null;
  }

  private async upsertFeatureSummary(params: {
    actorId: string;
    userId: string | null;
    deviceId: string;
    platform: string;
    featureKey: string;
    count: number;
    durationMs: number;
    todayUtc: string;
    now: Date;
  }): Promise<void> {
    const {
      actorId,
      userId,
      deviceId,
      platform,
      featureKey,
      count,
      durationMs,
      todayUtc,
      now,
    } = params;

    const existing = await this.prisma.userFeatureSummary.findUnique({
      where: { actorId_featureKey: { actorId, featureKey } },
    });

    if (!existing) {
      try {
        await this.prisma.userFeatureSummary.create({
          data: {
            actorId,
            userId,
            deviceId,
            featureKey,
            platform,
            totalEvents: count,
            totalDurationMs: BigInt(durationMs),
            activeDaysCount: 1,
            lastActiveDay: todayUtc,
            firstUsedAt: now,
            lastUsedAt: now,
          },
        });
        return;
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code !== 'P2002') {
          throw err;
        }
        const concurrent = await this.prisma.userFeatureSummary.findUnique({
          where: { actorId_featureKey: { actorId, featureKey } },
        });
        if (!concurrent) {
          throw err;
        }
        await this.applySummaryUpdate(concurrent, params);
        return;
      }
    }

    await this.applySummaryUpdate(existing, params);
  }

  private async applySummaryUpdate(
    existing: { userId: string | null; lastActiveDay: string },
    params: {
      actorId: string;
      userId: string | null;
      deviceId: string;
      platform: string;
      featureKey: string;
      count: number;
      durationMs: number;
      todayUtc: string;
      now: Date;
    },
  ): Promise<void> {
    const isNewDay = existing.lastActiveDay !== params.todayUtc;
    await this.prisma.userFeatureSummary.update({
      where: {
        actorId_featureKey: {
          actorId: params.actorId,
          featureKey: params.featureKey,
        },
      },
      data: {
        userId: params.userId ?? existing.userId,
        deviceId: params.deviceId,
        platform: params.platform,
        totalEvents: { increment: params.count },
        totalDurationMs: { increment: BigInt(params.durationMs) },
        lastUsedAt: params.now,
        ...(isNewDay
          ? { activeDaysCount: { increment: 1 }, lastActiveDay: params.todayUtc }
          : {}),
      },
    });
  }
}
