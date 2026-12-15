-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "ShortRequestStatus" AS ENUM ('PENDING', 'PROCESSING', 'UPLOADING', 'QUOTA_DEFERRED', 'PUBLISHED', 'FAILED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "ShortRequest" (
    "id" TEXT NOT NULL,
    "status" "ShortRequestStatus" NOT NULL DEFAULT 'PENDING',
    "userId" TEXT,
    "userEmail" TEXT,
    "creatorName" TEXT,
    "sourceVideoId" TEXT NOT NULL,
    "sourceVideoTitle" TEXT NOT NULL,
    "sourceVideoThumbnail" TEXT,
    "sourceChannelId" TEXT,
    "sourceChannelName" TEXT,
    "sourceChannelThumbnail" TEXT,
    "language" TEXT,
    "category" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "clipStartTime" DOUBLE PRECISION NOT NULL,
    "clipEndTime" DOUBLE PRECISION NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "cropOffsetX" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "framingMode" TEXT NOT NULL DEFAULT 'portrait9x16',
    "publishedYoutubeId" TEXT,
    "errorMessage" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "claimedAt" TIMESTAMP(3),
    "nextRetryAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShortRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ShortRequest_publishedYoutubeId_key" ON "ShortRequest"("publishedYoutubeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ShortRequest_status_nextRetryAt_createdAt_idx" ON "ShortRequest"("status", "nextRetryAt", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ShortRequest_userId_createdAt_idx" ON "ShortRequest"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ShortRequest_sourceVideoId_idx" ON "ShortRequest"("sourceVideoId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ShortRequest_sourceChannelId_idx" ON "ShortRequest"("sourceChannelId");

-- AddForeignKey
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ShortRequest_userId_fkey'
    ) THEN
        ALTER TABLE "ShortRequest" ADD CONSTRAINT "ShortRequest_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
