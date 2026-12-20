CREATE TABLE "LegacyUserSyncState" (
  "id" TEXT PRIMARY KEY,
  "watermark" TIMESTAMPTZ NOT NULL,
  "lastFullSyncAt" TIMESTAMPTZ NOT NULL
);
CREATE TABLE "LegacyUserSyncExclusion" (
  "userId" TEXT PRIMARY KEY,
  "removedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE "LegacyUserLoginRefresh" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"(id) ON DELETE CASCADE,
  "completedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
