ALTER TABLE "Channel" ADD COLUMN "noticePending" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ContentNotice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "targetName" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "followers" TEXT[] NOT NULL,
    "nextAttempt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "cursor" TEXT NOT NULL DEFAULT '',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "retryIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "batchEnd" TEXT NOT NULL DEFAULT '',
    "batchFull" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "ContentNotice_publishedAt_idx" ON "ContentNotice"("publishedAt");
CREATE INDEX "ContentNotice_nextAttempt_idx" ON "ContentNotice"("nextAttempt");
CREATE TABLE "ChannelRevocation" (
    "channelId" TEXT NOT NULL PRIMARY KEY,
    "removedAt" TIMESTAMP(3) NOT NULL
);
