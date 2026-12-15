-- CreateTable
CREATE TABLE IF NOT EXISTS "AnalyticsEvent" (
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
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "UserFeatureSummary" (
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
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "FeatureUsageDaily" (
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
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DiscoveryNudgeEvent" (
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
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnalyticsEvent_createdAt_idx" ON "AnalyticsEvent"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnalyticsEvent_featureKey_createdAt_idx" ON "AnalyticsEvent"("featureKey", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnalyticsEvent_actorId_createdAt_idx" ON "AnalyticsEvent"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnalyticsEvent_eventType_createdAt_idx" ON "AnalyticsEvent"("eventType", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnalyticsEvent_platform_createdAt_idx" ON "AnalyticsEvent"("platform", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnalyticsEvent_settingKey_createdAt_idx" ON "AnalyticsEvent"("settingKey", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "UserFeatureSummary_actorId_featureKey_key" ON "UserFeatureSummary"("actorId", "featureKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UserFeatureSummary_featureKey_lastUsedAt_idx" ON "UserFeatureSummary"("featureKey", "lastUsedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UserFeatureSummary_userId_idx" ON "UserFeatureSummary"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UserFeatureSummary_deviceId_idx" ON "UserFeatureSummary"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "FeatureUsageDaily_date_platform_featureKey_key" ON "FeatureUsageDaily"("date", "platform", "featureKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FeatureUsageDaily_date_platform_idx" ON "FeatureUsageDaily"("date", "platform");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FeatureUsageDaily_featureKey_date_idx" ON "FeatureUsageDaily"("featureKey", "date");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiscoveryNudgeEvent_actorId_featureKey_shownAt_idx" ON "DiscoveryNudgeEvent"("actorId", "featureKey", "shownAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiscoveryNudgeEvent_cohort_status_shownAt_idx" ON "DiscoveryNudgeEvent"("cohort", "status", "shownAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiscoveryNudgeEvent_featureKey_status_idx" ON "DiscoveryNudgeEvent"("featureKey", "status");
