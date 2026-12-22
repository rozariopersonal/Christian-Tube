import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { asReadOnlyPostgresUrl } from './read-only-postgres-url';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const databaseUrl = process.env.DATABASE_URL;
    const options = process.env.PIPELINE_DASHBOARD_READ_ONLY === 'true' && databaseUrl
      ? { datasources: { db: { url: asReadOnlyPostgresUrl(databaseUrl) } } }
      : {};
    super(options);
  }

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log('✅ Prisma connected successfully to PostgreSQL database.');

      if (process.env.PIPELINE_DASHBOARD_READ_ONLY === 'true') {
        this.logger.log('Dashboard read-only mode: schema initialization skipped.');
        return;
      }

      // V2 runs Prisma migrations before starting the application.
      if (process.env.PRODUCTION_GENERATION === 'v2' && process.env.PROD_V2_MIGRATIONS_READY === 'true') {
        this.logger.log('Prisma migrations manage the production V2 schema.');
        return;
      }

      await this.ensureOnlineBibleSchema();
      await this.ensureCoreSchema();
      await this.ensureEmbeddingSchema();
      await this.ensureAnalyticsSchema();
      await this.ensureShortsSchema();
      this.logger.log('✅ PostgreSQL database tables verified and created.');
    } catch (e: any) {
      this.logger.error(`⚠️ Prisma connection or table init error: ${e.message}`);
    }
  }

  private async ensureCoreSchema() {
    const statements: [string, string][] = [
      [
        'WebSession table',
        `CREATE TABLE IF NOT EXISTS "WebSession" (
          "tokenHash" TEXT NOT NULL PRIMARY KEY,
          "userId" TEXT NOT NULL,
          "email" TEXT NOT NULL,
          "expiresAt" TIMESTAMP(3) NOT NULL
        )`,
      ],
      [
        'WebSession index',
        `CREATE INDEX IF NOT EXISTS "WebSession_expiresAt_idx" ON "WebSession"("expiresAt")`,
      ],
      [
        'Channel table',
        `CREATE TABLE IF NOT EXISTS "Channel" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "name" TEXT NOT NULL,
          "description" TEXT,
          "thumbnail" TEXT,
          "subscriberCount" TEXT,
          "category" TEXT,
          "language" TEXT,
          "languages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
          "isActive" BOOLEAN NOT NULL DEFAULT true,
          "syncCursor" TEXT,
          "syncStatus" TEXT DEFAULT 'IDLE',
          "lastSyncedAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ],
      [
        'Channel languages column',
        `ALTER TABLE "Channel" ADD COLUMN IF NOT EXISTS "languages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`,
      ],
      [
        'Channel syncCursor column',
        `ALTER TABLE "Channel" ADD COLUMN IF NOT EXISTS "syncCursor" TEXT`,
      ],
      [
        'Channel syncStatus column',
        `ALTER TABLE "Channel" ADD COLUMN IF NOT EXISTS "syncStatus" TEXT DEFAULT 'IDLE'`,
      ],
      [
        'VideoKind enum',
        `DO $$ BEGIN
          CREATE TYPE "VideoKind" AS ENUM ('VIDEO', 'SHORT', 'SONG');
        EXCEPTION WHEN duplicate_object THEN NULL;
        END $$`,
      ],
      [
        'VideoGroup table',
        `CREATE TABLE IF NOT EXISTS "VideoGroup" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "name" TEXT NOT NULL,
          "slug" TEXT NOT NULL UNIQUE,
          "description" TEXT,
          "coverUrl" TEXT,
          "iconName" TEXT NOT NULL DEFAULT 'folder',
          "iconColor" TEXT NOT NULL DEFAULT 'accent',
          "isActive" BOOLEAN NOT NULL DEFAULT true,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ],
      [
        'Video table',
        `CREATE TABLE IF NOT EXISTS "Video" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "type" TEXT NOT NULL DEFAULT 'VIDEO',
          "mediaKind" "VideoKind" NOT NULL DEFAULT 'VIDEO',
          "title" TEXT NOT NULL,
          "description" TEXT NOT NULL,
          "thumbnail" TEXT NOT NULL,
          "channelId" TEXT,
          "groupId" TEXT,
          "channelName" TEXT NOT NULL,
          "channelThumbnail" TEXT,
          "channelSubscriberCount" TEXT,
          "publishedAt" TIMESTAMP(3) NOT NULL,
          "curatedAt" TIMESTAMP(3),
          "duration" TEXT NOT NULL,
          "viewCount" INTEGER NOT NULL DEFAULT 0,
          "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
          "category" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ],
      [
        'Video channelId nullability',
        `ALTER TABLE "Video" ALTER COLUMN "channelId" DROP NOT NULL`,
      ],
      [
        'Video groupId column',
        `ALTER TABLE "Video" ADD COLUMN IF NOT EXISTS "groupId" TEXT`,
      ],
      [
        'Video mediaKind column',
        `ALTER TABLE "Video" ADD COLUMN IF NOT EXISTS "mediaKind" "VideoKind" NOT NULL DEFAULT 'VIDEO'`,
      ],
      [
        'Video curatedAt column',
        `ALTER TABLE "Video" ADD COLUMN IF NOT EXISTS "curatedAt" TIMESTAMP(3)`,
      ],
      [
        'Video hasCaptions column',
        `ALTER TABLE "Video" ADD COLUMN IF NOT EXISTS "hasCaptions" BOOLEAN`,
      ],
      [
        'VideoRequest table',
        `CREATE TABLE IF NOT EXISTS "VideoRequest" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "videoUrl" TEXT NOT NULL,
          "youtubeVideoId" TEXT NOT NULL,
          "title" TEXT,
          "thumbnail" TEXT,
          "channelName" TEXT,
          "duration" TEXT,
          "requestedKind" "VideoKind" NOT NULL DEFAULT 'VIDEO',
          "requestedGroupName" TEXT,
          "requestedGroupIcon" TEXT,
          "notes" TEXT,
          "status" TEXT NOT NULL DEFAULT 'PENDING',
          "submittedBy" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ],
      [
        'AudioSeries groupId compatibility block',
        `DO $$ BEGIN
          IF to_regclass('"AudioSeries"') IS NOT NULL THEN
            ALTER TABLE "AudioSeries" ADD COLUMN IF NOT EXISTS "groupId" TEXT;
            CREATE INDEX IF NOT EXISTS "AudioSeries_groupId_idx" ON "AudioSeries"("groupId");
          END IF;
        END $$`,
      ],
      [
        'ChannelRequest table',
        `CREATE TABLE IF NOT EXISTS "ChannelRequest" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "channelUrl" TEXT NOT NULL,
          "channelName" TEXT,
          "notes" TEXT,
          "status" TEXT NOT NULL DEFAULT 'PENDING',
          "submittedBy" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ],
      [
        'ChannelRequest channelName column',
        `ALTER TABLE "ChannelRequest" ADD COLUMN IF NOT EXISTS "channelName" TEXT`,
      ],
      [
        'User table',
        `CREATE TABLE IF NOT EXISTS "User" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "email" TEXT NOT NULL UNIQUE,
          "displayName" TEXT,
          "photoUrl" TEXT,
          "isBlocked" BOOLEAN NOT NULL DEFAULT false,
          "role" TEXT NOT NULL DEFAULT 'USER',
          "lastLoginAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ],
      [
        'MicroFeedItem table',
        `CREATE TABLE IF NOT EXISTS "MicroFeedItem" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "engine" TEXT NOT NULL DEFAULT 'scripture',
          "bookNumber" INTEGER,
          "bookName" TEXT,
          "chapter" INTEGER,
          "startVerse" INTEGER,
          "endVerse" INTEGER,
          "referenceLabel" TEXT NOT NULL,
          "text" TEXT NOT NULL,
          "translation" TEXT NOT NULL DEFAULT 'WEB',
          "category" TEXT NOT NULL DEFAULT 'General',
          "backgroundPreset" TEXT NOT NULL DEFAULT 'mountain_dawn',
          "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
          "likesCount" INTEGER NOT NULL DEFAULT 0,
          "sharesCount" INTEGER NOT NULL DEFAULT 0,
          "isFeatured" BOOLEAN NOT NULL DEFAULT false,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ],
      [
        'Video channelId index',
        `CREATE INDEX IF NOT EXISTS "Video_channelId_idx" ON "Video"("channelId")`,
      ],
      [
        'Video groupId index',
        `CREATE INDEX IF NOT EXISTS "Video_groupId_idx" ON "Video"("groupId")`,
      ],
      [
        'Video mediaKind index',
        `CREATE INDEX IF NOT EXISTS "Video_mediaKind_idx" ON "Video"("mediaKind")`,
      ],
      [
        'Video curatedAt index',
        `CREATE INDEX IF NOT EXISTS "Video_curatedAt_idx" ON "Video"("curatedAt")`,
      ],
      [
        'Video publishedAt index',
        `CREATE INDEX IF NOT EXISTS "Video_publishedAt_idx" ON "Video"("publishedAt")`,
      ],
      [
        'Video type index',
        `CREATE INDEX IF NOT EXISTS "Video_type_idx" ON "Video"("type")`,
      ],
      [
        'Video category index',
        `CREATE INDEX IF NOT EXISTS "Video_category_idx" ON "Video"("category")`,
      ],
      [
        'VideoGroup isActive index',
        `CREATE INDEX IF NOT EXISTS "VideoGroup_isActive_idx" ON "VideoGroup"("isActive")`,
      ],
      [
        'VideoGroup name index',
        `CREATE INDEX IF NOT EXISTS "VideoGroup_name_idx" ON "VideoGroup"("name")`,
      ],
      [
        'VideoRequest status index',
        `CREATE INDEX IF NOT EXISTS "VideoRequest_status_createdAt_idx" ON "VideoRequest"("status", "createdAt")`,
      ],
      [
        'VideoRequest youtubeVideoId index',
        `CREATE INDEX IF NOT EXISTS "VideoRequest_youtubeVideoId_idx" ON "VideoRequest"("youtubeVideoId")`,
      ],
      [
        'Channel isActive index',
        `CREATE INDEX IF NOT EXISTS "Channel_isActive_idx" ON "Channel"("isActive")`,
      ],
      [
        'Channel category index',
        `CREATE INDEX IF NOT EXISTS "Channel_category_idx" ON "Channel"("category")`,
      ],
      [
        'User isBlocked index',
        `CREATE INDEX IF NOT EXISTS "User_isBlocked_idx" ON "User"("isBlocked")`,
      ],
      [
        'User email index',
        `CREATE INDEX IF NOT EXISTS "User_email_idx" ON "User"("email")`,
      ],
      [
        'MicroFeedItem engine index',
        `CREATE INDEX IF NOT EXISTS "MicroFeedItem_engine_idx" ON "MicroFeedItem"("engine")`,
      ],
      [
        'MicroFeedItem category index',
        `CREATE INDEX IF NOT EXISTS "MicroFeedItem_category_idx" ON "MicroFeedItem"("category")`,
      ],
      [
        'MicroFeedItem isFeatured index',
        `CREATE INDEX IF NOT EXISTS "MicroFeedItem_isFeatured_idx" ON "MicroFeedItem"("isFeatured")`,
      ],
    ];

    for (const [name, sql] of statements) {
      try {
        await this.$executeRawUnsafe(sql);
      } catch (e: any) {
        this.logger.warn(`Core schema step '${name}' failed: ${e.message}`);
      }
    }
  }

  /**
   * Creates the pgvector extension, the shared VideoPipelineStatus table, the
   * VideoEmbedding table, and the HNSW index. Idempotent; safe to run every
   * boot. Each step is isolated so a single failure (e.g. CREATE EXTENSION on
   * a restricted pooled connection) cannot prevent the table from existing.
   */
  private async ensureEmbeddingSchema() {
    const steps: [string, string][] = [
      ["extension", `CREATE EXTENSION IF NOT EXISTS vector`],
      [
        "VideoPipelineStatus table",
        `CREATE TABLE IF NOT EXISTS "VideoPipelineStatus" (
           "videoId" TEXT NOT NULL PRIMARY KEY,
           "contentVersion" INTEGER NOT NULL DEFAULT 0,
           "ingest" JSONB NOT NULL DEFAULT '{}'::jsonb,
           "transcription" JSONB NOT NULL DEFAULT '{}'::jsonb,
           "chunk" JSONB NOT NULL DEFAULT '{}'::jsonb,
           "embedding" JSONB NOT NULL DEFAULT '{}'::jsonb,
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "VideoPipelineStatus_videoId_fkey"
             FOREIGN KEY ("videoId") REFERENCES "Video"("id")
             ON DELETE CASCADE ON UPDATE CASCADE
         )`,
      ],
      [
        "VideoPipelineStatus transcription status index",
        `CREATE INDEX IF NOT EXISTS "VideoPipelineStatus_transcription_status_idx"
          ON "VideoPipelineStatus" ((transcription->>'status'))
          WHERE transcription->>'status' IN ('pending', 'failed')`,
      ],
      [
        "VideoPipelineStatus embedding status index",
        `CREATE INDEX IF NOT EXISTS "VideoPipelineStatus_embedding_status_idx"
          ON "VideoPipelineStatus" ((embedding->>'status'))
          WHERE embedding->>'status' IN ('pending', 'failed')`,
      ],
      [
        "VideoChunk table",
        `CREATE TABLE IF NOT EXISTS "VideoChunk" (
           "id" SERIAL PRIMARY KEY,
           "videoId" TEXT NOT NULL,
           "seq" INTEGER NOT NULL,
           "kind" TEXT NOT NULL DEFAULT 'idea',
           "title" TEXT,
           "content" TEXT NOT NULL,
           "quoteText" TEXT,
           "scriptureRefs" JSONB,
           "startSec" DOUBLE PRECISION,
           "endSec" DOUBLE PRECISION,
           "source" TEXT NOT NULL DEFAULT 'caption',
           "embedding" vector(384),
           "model" TEXT,
           "version" INTEGER NOT NULL DEFAULT 0,
           "digest" TEXT,
           "embeddingStatus" TEXT NOT NULL DEFAULT 'pending',
           "embeddingError" TEXT,
           "embeddingRetryCount" INTEGER NOT NULL DEFAULT 0,
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "VideoChunk_videoId_fkey"
             FOREIGN KEY ("videoId") REFERENCES "Video"("id")
             ON DELETE CASCADE ON UPDATE CASCADE
         )`,
      ],
      [
        "VideoChunk split columns",
        `ALTER TABLE "VideoChunk" ALTER COLUMN "embedding" DROP NOT NULL`,
      ],
      [
        "VideoChunk model nullability",
        `ALTER TABLE "VideoChunk" ALTER COLUMN "model" DROP NOT NULL`,
      ],
      [
        "VideoChunk embeddingStatus column",
        `ALTER TABLE "VideoChunk" ADD COLUMN IF NOT EXISTS "embeddingStatus" TEXT DEFAULT 'pending'`,
      ],
      [
        "VideoChunk embeddingError column",
        `ALTER TABLE "VideoChunk" ADD COLUMN IF NOT EXISTS "embeddingError" TEXT`,
      ],
      [
        "VideoChunk embeddingRetryCount column",
        `ALTER TABLE "VideoChunk" ADD COLUMN IF NOT EXISTS "embeddingRetryCount" INTEGER DEFAULT 0`,
      ],
      [
        "Transcription table",
        `CREATE TABLE IF NOT EXISTS "Transcription" (
           "videoId" TEXT NOT NULL PRIMARY KEY,
           "content" TEXT NOT NULL,
           "source" TEXT NOT NULL DEFAULT 'parakeet',
           "contentVersion" INTEGER NOT NULL DEFAULT 0,
           "wordCount" INTEGER,
           "segmentCount" INTEGER,
           "maxSec" DOUBLE PRECISION,
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "Transcription_videoId_fkey"
             FOREIGN KEY ("videoId") REFERENCES "Video"("id")
             ON DELETE CASCADE ON UPDATE CASCADE
         )`,
      ],
      [
        "Transcription contentVersion index",
        `CREATE INDEX IF NOT EXISTS "Transcription_contentVersion_idx"
          ON "Transcription"("contentVersion")`,
      ],
      [
        "VideoChunk indexes",
        `CREATE UNIQUE INDEX IF NOT EXISTS "VideoChunk_videoId_seq_key" ON "VideoChunk"("videoId", "seq")`,
      ],
      [
        "VideoChunk model version index",
        `CREATE INDEX IF NOT EXISTS "VideoChunk_model_version_idx" ON "VideoChunk"("model", "version")`,
      ],
      [
        "VideoChunk embedding status index",
        `CREATE INDEX IF NOT EXISTS "VideoChunk_embedding_status_idx"
           ON "VideoChunk"("embeddingStatus")
           WHERE "embeddingStatus" IS DISTINCT FROM 'completed'`,
      ],
      [
        "VideoChunk embedding HNSW index",
        `CREATE INDEX IF NOT EXISTS "VideoChunk_embedding_hnsw_idx"
           ON "VideoChunk" USING hnsw ("embedding" vector_cosine_ops)
           WITH (m = 16, ef_construction = 64)`,
      ],
    ];

    for (const [name, sql] of steps) {
      try {
        await this.$executeRawUnsafe(sql);
      } catch (e: any) {
        this.logger.warn(
          `Embedding schema step '${name}' failed: ${e.message}`,
        );
      }
    }
  }

  async ensureOnlineBibleSchema() {
    const statements = [
      `CREATE TABLE IF NOT EXISTS "OnlineBibleChapter" (
        "id" SERIAL NOT NULL,
        "versionId" TEXT NOT NULL,
        "bookNumber" INTEGER NOT NULL,
        "chapter" INTEGER NOT NULL,
        "provider" TEXT NOT NULL,
        "verses" JSONB NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "OnlineBibleChapter_pkey" PRIMARY KEY ("id")
      )`,
      `CREATE INDEX IF NOT EXISTS "OnlineBibleChapter_versionId_idx" ON "OnlineBibleChapter"("versionId")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "OnlineBibleChapter_versionId_bookNumber_chapter_key" ON "OnlineBibleChapter"("versionId", "bookNumber", "chapter")`,
    ];
    for (const sql of statements) {
      try {
        await this.$executeRawUnsafe(sql);
      } catch (e: any) {
        this.logger.warn(`OnlineBibleChapter schema init failed: ${e.message}`);
      }
    }
  }

  private async ensureAnalyticsSchema() {
    const statements: [string, string][] = [
      [
        'AnalyticsEvent table',
        `CREATE TABLE IF NOT EXISTS "AnalyticsEvent" (
          "id" TEXT NOT NULL,
          "actorId" TEXT NOT NULL,
          "userId" TEXT,
          "deviceId" TEXT NOT NULL,
          "platform" TEXT NOT NULL,
          "appVersion" TEXT,
          "eventType" TEXT NOT NULL,
          "featureKey" TEXT NOT NULL,
          "actionName" TEXT,
          "screenName" TEXT,
          "route" TEXT,
          "settingKey" TEXT,
          "settingValue" TEXT,
          "previousValue" TEXT,
          "isDefaultValue" BOOLEAN,
          "durationMs" INTEGER NOT NULL DEFAULT 0,
          "sessionId" TEXT,
          "metadata" JSONB,
          "clientTimestamp" TIMESTAMP(3) NOT NULL,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
        )`,
      ],
      [
        'AnalyticsEvent createdAt index',
        `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_createdAt_idx" ON "AnalyticsEvent"("createdAt")`,
      ],
      [
        'AnalyticsEvent featureKey createdAt index',
        `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_featureKey_createdAt_idx" ON "AnalyticsEvent"("featureKey", "createdAt")`,
      ],
      [
        'AnalyticsEvent actorId createdAt index',
        `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_actorId_createdAt_idx" ON "AnalyticsEvent"("actorId", "createdAt")`,
      ],
      [
        'AnalyticsEvent eventType createdAt index',
        `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_eventType_createdAt_idx" ON "AnalyticsEvent"("eventType", "createdAt")`,
      ],
      [
        'AnalyticsEvent platform createdAt index',
        `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_platform_createdAt_idx" ON "AnalyticsEvent"("platform", "createdAt")`,
      ],
      [
        'AnalyticsEvent settingKey createdAt index',
        `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_settingKey_createdAt_idx" ON "AnalyticsEvent"("settingKey", "createdAt")`,
      ],
      [
        'UserFeatureSummary table',
        `CREATE TABLE IF NOT EXISTS "UserFeatureSummary" (
          "id" TEXT NOT NULL,
          "actorId" TEXT NOT NULL,
          "userId" TEXT,
          "deviceId" TEXT NOT NULL,
          "featureKey" TEXT NOT NULL,
          "platform" TEXT NOT NULL DEFAULT 'unknown',
          "totalEvents" INTEGER NOT NULL DEFAULT 0,
          "totalDurationMs" BIGINT NOT NULL DEFAULT 0,
          "activeDaysCount" INTEGER NOT NULL DEFAULT 1,
          "lastActiveDay" TEXT NOT NULL,
          "firstUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "dismissedUntil" TIMESTAMP(3),
          "lastNudgeShownAt" TIMESTAMP(3),
          "lastNudgeClickedAt" TIMESTAMP(3),
          CONSTRAINT "UserFeatureSummary_pkey" PRIMARY KEY ("id")
        )`,
      ],
      [
        'UserFeatureSummary actorId featureKey unique index',
        `CREATE UNIQUE INDEX IF NOT EXISTS "UserFeatureSummary_actorId_featureKey_key" ON "UserFeatureSummary"("actorId", "featureKey")`,
      ],
      [
        'UserFeatureSummary featureKey lastUsedAt index',
        `CREATE INDEX IF NOT EXISTS "UserFeatureSummary_featureKey_lastUsedAt_idx" ON "UserFeatureSummary"("featureKey", "lastUsedAt")`,
      ],
      [
        'UserFeatureSummary userId index',
        `CREATE INDEX IF NOT EXISTS "UserFeatureSummary_userId_idx" ON "UserFeatureSummary"("userId")`,
      ],
      [
        'UserFeatureSummary deviceId index',
        `CREATE INDEX IF NOT EXISTS "UserFeatureSummary_deviceId_idx" ON "UserFeatureSummary"("deviceId")`,
      ],
      [
        'FeatureUsageDaily table',
        `CREATE TABLE IF NOT EXISTS "FeatureUsageDaily" (
          "id" TEXT NOT NULL,
          "date" TEXT NOT NULL,
          "platform" TEXT NOT NULL,
          "featureKey" TEXT NOT NULL,
          "uniqueActors" INTEGER NOT NULL DEFAULT 0,
          "totalEvents" INTEGER NOT NULL DEFAULT 0,
          "totalDurationMs" BIGINT NOT NULL DEFAULT 0,
          "avgDurationMs" INTEGER NOT NULL DEFAULT 0,
          "repeat7dActors" INTEGER NOT NULL DEFAULT 0,
          CONSTRAINT "FeatureUsageDaily_pkey" PRIMARY KEY ("id")
        )`,
      ],
      [
        'FeatureUsageDaily date platform featureKey unique index',
        `CREATE UNIQUE INDEX IF NOT EXISTS "FeatureUsageDaily_date_platform_featureKey_key" ON "FeatureUsageDaily"("date", "platform", "featureKey")`,
      ],
      [
        'FeatureUsageDaily date platform index',
        `CREATE INDEX IF NOT EXISTS "FeatureUsageDaily_date_platform_idx" ON "FeatureUsageDaily"("date", "platform")`,
      ],
      [
        'FeatureUsageDaily featureKey date index',
        `CREATE INDEX IF NOT EXISTS "FeatureUsageDaily_featureKey_date_idx" ON "FeatureUsageDaily"("featureKey", "date")`,
      ],
      [
        'DiscoveryNudgeEvent table',
        `CREATE TABLE IF NOT EXISTS "DiscoveryNudgeEvent" (
          "id" TEXT NOT NULL,
          "nudgeId" TEXT NOT NULL,
          "actorId" TEXT NOT NULL,
          "userId" TEXT,
          "deviceId" TEXT NOT NULL,
          "platform" TEXT NOT NULL,
          "featureKey" TEXT NOT NULL,
          "triggerReason" TEXT NOT NULL,
          "cohort" TEXT NOT NULL,
          "status" TEXT NOT NULL,
          "shownAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "clickedAt" TIMESTAMP(3),
          "dismissedAt" TIMESTAMP(3),
          "convertedAt" TIMESTAMP(3),
          CONSTRAINT "DiscoveryNudgeEvent_pkey" PRIMARY KEY ("id")
        )`,
      ],
      [
        'DiscoveryNudgeEvent actorId featureKey shownAt index',
        `CREATE INDEX IF NOT EXISTS "DiscoveryNudgeEvent_actorId_featureKey_shownAt_idx" ON "DiscoveryNudgeEvent"("actorId", "featureKey", "shownAt")`,
      ],
      [
        'DiscoveryNudgeEvent cohort status shownAt index',
        `CREATE INDEX IF NOT EXISTS "DiscoveryNudgeEvent_cohort_status_shownAt_idx" ON "DiscoveryNudgeEvent"("cohort", "status", "shownAt")`,
      ],
      [
        'DiscoveryNudgeEvent featureKey status index',
        `CREATE INDEX IF NOT EXISTS "DiscoveryNudgeEvent_featureKey_status_idx" ON "DiscoveryNudgeEvent"("featureKey", "status")`,
      ],
    ];

    for (const [name, sql] of statements) {
      try {
        await this.$executeRawUnsafe(sql);
      } catch (e: any) {
        this.logger.warn(`Analytics schema step '${name}' failed: ${e.message}`);
      }
    }
  }

  private async ensureShortsSchema() {
    const statements: [string, string][] = [
      [
        'ShortRequestStatus enum',
        `DO $$ BEGIN
          CREATE TYPE "ShortRequestStatus" AS ENUM ('PENDING', 'PROCESSING', 'UPLOADING', 'QUOTA_DEFERRED', 'PUBLISHED', 'FAILED');
        EXCEPTION WHEN duplicate_object THEN NULL;
        END $$`,
      ],
      [
        'ShortRequest table',
        `CREATE TABLE IF NOT EXISTS "ShortRequest" (
          "id" TEXT NOT NULL PRIMARY KEY,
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
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ],
      [
        'ShortRequest publishedYoutubeId unique index',
        `CREATE UNIQUE INDEX IF NOT EXISTS "ShortRequest_publishedYoutubeId_key" ON "ShortRequest"("publishedYoutubeId")`,
      ],
      [
        'ShortRequest queue index',
        `CREATE INDEX IF NOT EXISTS "ShortRequest_status_nextRetryAt_createdAt_idx" ON "ShortRequest"("status", "nextRetryAt", "createdAt")`,
      ],
      [
        'ShortRequest userId createdAt index',
        `CREATE INDEX IF NOT EXISTS "ShortRequest_userId_createdAt_idx" ON "ShortRequest"("userId", "createdAt" DESC)`,
      ],
      [
        'ShortRequest sourceVideoId index',
        `CREATE INDEX IF NOT EXISTS "ShortRequest_sourceVideoId_idx" ON "ShortRequest"("sourceVideoId")`,
      ],
      [
        'ShortRequest sourceChannelId index',
        `CREATE INDEX IF NOT EXISTS "ShortRequest_sourceChannelId_idx" ON "ShortRequest"("sourceChannelId")`,
      ],
    ];

    for (const [name, sql] of statements) {
      try {
        await this.$executeRawUnsafe(sql);
      } catch (e: any) {
        this.logger.warn(`Shorts schema step '${name}' failed: ${e.message}`);
      }
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
