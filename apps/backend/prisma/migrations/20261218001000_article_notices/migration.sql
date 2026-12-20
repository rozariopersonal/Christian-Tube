ALTER TABLE "ContentNotice" ADD COLUMN "articleLanguage" TEXT,
ADD COLUMN "releaseRevision" TEXT, ADD COLUMN "articleScope" TEXT;

CREATE TABLE "ArticleNoticeCheckpoint" (
  "scope" TEXT PRIMARY KEY,
  "revision" TEXT NOT NULL,
  "seen" JSONB NOT NULL
);

CREATE TABLE "ArticleNoticeReceipt" (
  "scope" TEXT NOT NULL,
  "revision" TEXT NOT NULL,
  PRIMARY KEY ("scope", "revision")
);
