import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';

export type FeatureUsage = { featureKey: string; count: number; durationMs: number };

export function featureSummaryBatch(
  identity: { actorId: string; userId: string | null; deviceId: string; platform: string },
  usage: FeatureUsage[],
  todayUtc: string,
  now: Date,
): Prisma.Sql {
  const rows = usage.map(item => ({ ...item, id: randomUUID() }));
  const timestamp = now.toISOString();
  return Prisma.sql`
    INSERT INTO "UserFeatureSummary" AS current (
      "id", "actorId", "userId", "deviceId", "featureKey", "platform",
      "totalEvents", "totalDurationMs", "activeDaysCount", "lastActiveDay", "firstUsedAt", "lastUsedAt"
    )
    SELECT x.id, ${identity.actorId}, ${identity.userId}::text, ${identity.deviceId}, x."featureKey",
      ${identity.platform}, x.count, x."durationMs", 1, ${todayUtc},
      ${timestamp}::timestamptz AT TIME ZONE 'UTC', ${timestamp}::timestamptz AT TIME ZONE 'UTC'
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
      AS x(id text, "featureKey" text, count integer, "durationMs" bigint)
    ON CONFLICT ("actorId", "featureKey") DO UPDATE SET
      "userId" = COALESCE(EXCLUDED."userId", current."userId"),
      "deviceId" = CASE WHEN EXCLUDED."lastUsedAt" >= current."lastUsedAt" THEN EXCLUDED."deviceId" ELSE current."deviceId" END,
      platform = CASE WHEN EXCLUDED."lastUsedAt" >= current."lastUsedAt" THEN EXCLUDED.platform ELSE current.platform END,
      "totalEvents" = current."totalEvents" + EXCLUDED."totalEvents",
      "totalDurationMs" = current."totalDurationMs" + EXCLUDED."totalDurationMs",
      "activeDaysCount" = current."activeDaysCount" + CASE WHEN EXCLUDED."lastActiveDay" > current."lastActiveDay" THEN 1 ELSE 0 END,
      "lastActiveDay" = GREATEST(current."lastActiveDay", EXCLUDED."lastActiveDay"),
      "lastUsedAt" = GREATEST(current."lastUsedAt", EXCLUDED."lastUsedAt")
  `;
}
