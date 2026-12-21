CREATE TABLE "LegacyUserMigrationRequest" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "LegacyUserMigrationRequest_nextAttemptAt_idx" ON "LegacyUserMigrationRequest" ("nextAttemptAt");

CREATE TABLE "ProductionV2WebSubDelivery" (
  "videoId" TEXT PRIMARY KEY,
  "channelId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "publishedAt" TIMESTAMPTZ NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "leaseUntil" TIMESTAMPTZ,
  "leaseToken" TEXT,
  "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "ProductionV2WebSubDelivery_nextAttemptAt_idx" ON "ProductionV2WebSubDelivery" ("nextAttemptAt");
