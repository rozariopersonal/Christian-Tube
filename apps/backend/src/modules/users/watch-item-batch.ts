import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface WatchItemWrite {
  itemType: string;
  itemId: string;
  positionSeconds: number;
  durationSeconds: number;
  payloadJson: string | null;
  isDeleted: boolean;
  clientUpdatedAt: string;
}

// One statement per batch preserves the same last-write-wins rule as single writes.
export async function writeWatchItemBatch(prisma: PrismaService, userId: string, rows: WatchItemWrite[]) {
  await prisma.$executeRaw(Prisma.sql`
    INSERT INTO "UserWatchItem" (
      "id", "userId", "itemType", "itemId", "positionSeconds", "durationSeconds",
      "payloadJson", "isDeleted", "clientUpdatedAt", "createdAt"
    )
    SELECT gen_random_uuid()::text, ${userId}, x."itemType", x."itemId", x."positionSeconds",
      x."durationSeconds", x."payloadJson", x."isDeleted", x."clientUpdatedAt", now()
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS x(
      "itemType" text, "itemId" text, "positionSeconds" integer, "durationSeconds" integer,
      "payloadJson" text, "isDeleted" boolean, "clientUpdatedAt" timestamp
    )
    ON CONFLICT ("userId", "itemType", "itemId") DO UPDATE
    SET "positionSeconds" = EXCLUDED."positionSeconds",
        "durationSeconds" = EXCLUDED."durationSeconds",
        "payloadJson" = COALESCE(EXCLUDED."payloadJson", "UserWatchItem"."payloadJson"),
        "isDeleted" = EXCLUDED."isDeleted",
        "clientUpdatedAt" = EXCLUDED."clientUpdatedAt"
    WHERE "UserWatchItem"."clientUpdatedAt" <= EXCLUDED."clientUpdatedAt"
  `);
}
