import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface UserItemWrite {
  id: string;
  itemType: string;
  feature: string;
  targetId: string;
  versionId: string;
  book: string;
  chapter: number;
  verseStart: number;
  verseEnd: number;
  startOffset: number;
  endOffset: number;
  color: string | null;
  colorIndex: number | null;
  text: string;
  contextText: string | null;
  payloadJson: string | null;
  isDeleted: boolean;
  clientUpdatedAt: string;
  createdAt: string;
}

export async function writeUserItemBatch(prisma: PrismaService, userId: string, rows: UserItemWrite[]) {
  await prisma.$executeRaw(Prisma.sql`
    INSERT INTO "UserItem" (
      "id", "userId", "itemType", "feature", "targetId", "versionId", "book", "chapter",
      "verseStart", "verseEnd", "startOffset", "endOffset", "color", "colorIndex",
      "text", "contextText", "payloadJson", "isDeleted", "clientUpdatedAt", "createdAt"
    )
    SELECT x."id", ${userId}, x."itemType", x."feature", x."targetId", x."versionId", x."book",
      x."chapter", x."verseStart", x."verseEnd", x."startOffset", x."endOffset", x."color",
      x."colorIndex", x."text", x."contextText", x."payloadJson", x."isDeleted",
      x."clientUpdatedAt", x."createdAt"
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS x(
      "id" text, "itemType" text, "feature" text, "targetId" text, "versionId" text, "book" text,
      "chapter" integer, "verseStart" integer, "verseEnd" integer, "startOffset" integer,
      "endOffset" integer, "color" text, "colorIndex" integer, "text" text, "contextText" text,
      "payloadJson" text, "isDeleted" boolean, "clientUpdatedAt" timestamp, "createdAt" timestamp
    )
    ON CONFLICT ("userId", "id") DO UPDATE
    SET "itemType" = EXCLUDED."itemType", "feature" = EXCLUDED."feature",
        "targetId" = EXCLUDED."targetId", "versionId" = EXCLUDED."versionId",
        "book" = EXCLUDED."book", "chapter" = EXCLUDED."chapter",
        "verseStart" = EXCLUDED."verseStart", "verseEnd" = EXCLUDED."verseEnd",
        "startOffset" = EXCLUDED."startOffset", "endOffset" = EXCLUDED."endOffset",
        "color" = EXCLUDED."color", "colorIndex" = EXCLUDED."colorIndex",
        "text" = EXCLUDED."text", "contextText" = EXCLUDED."contextText",
        "payloadJson" = COALESCE(EXCLUDED."payloadJson", "UserItem"."payloadJson"),
        "isDeleted" = EXCLUDED."isDeleted", "clientUpdatedAt" = EXCLUDED."clientUpdatedAt"
    WHERE "UserItem"."clientUpdatedAt" <= EXCLUDED."clientUpdatedAt"
  `);
}
