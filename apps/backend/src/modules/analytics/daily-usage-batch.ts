import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';

export type DailyUsageWrite = {
  date: string;
  platform: string;
  featureKey: string;
  uniqueActors: number;
  totalEvents: number;
  totalDurationMs: bigint;
  avgDurationMs: number;
  repeat7dActors: number;
};

type Writer = Pick<Prisma.TransactionClient, '$executeRaw'>;
const BATCH_SIZE = 500;

export async function writeDailyUsage(db: Writer, buckets: DailyUsageWrite[]): Promise<void> {
  for (let offset = 0; offset < buckets.length; offset += BATCH_SIZE) {
    const rows = buckets.slice(offset, offset + BATCH_SIZE).map(bucket => ({
      ...bucket, id: randomUUID(), totalDurationMs: bucket.totalDurationMs.toString(),
    }));
    await db.$executeRaw(Prisma.sql`
      INSERT INTO "FeatureUsageDaily" AS current (
        "id", date, platform, "featureKey", "uniqueActors", "totalEvents",
        "totalDurationMs", "avgDurationMs", "repeat7dActors"
      )
      SELECT x.id, x.date, x.platform, x."featureKey", x."uniqueActors", x."totalEvents",
        x."totalDurationMs", x."avgDurationMs", x."repeat7dActors"
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS x(
        id text, date text, platform text, "featureKey" text, "uniqueActors" integer,
        "totalEvents" integer, "totalDurationMs" bigint, "avgDurationMs" integer, "repeat7dActors" integer
      )
      ON CONFLICT (date, platform, "featureKey") DO UPDATE SET
        "uniqueActors" = EXCLUDED."uniqueActors", "totalEvents" = EXCLUDED."totalEvents",
        "totalDurationMs" = EXCLUDED."totalDurationMs", "avgDurationMs" = EXCLUDED."avgDurationMs",
        "repeat7dActors" = EXCLUDED."repeat7dActors"
      WHERE (current."uniqueActors", current."totalEvents", current."totalDurationMs", current."avgDurationMs", current."repeat7dActors")
        IS DISTINCT FROM (EXCLUDED."uniqueActors", EXCLUDED."totalEvents", EXCLUDED."totalDurationMs", EXCLUDED."avgDurationMs", EXCLUDED."repeat7dActors")
    `);
  }
}
