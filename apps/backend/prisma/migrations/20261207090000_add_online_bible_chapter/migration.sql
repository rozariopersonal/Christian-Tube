-- CreateTable
CREATE TABLE "OnlineBibleChapter" (
    "id" SERIAL NOT NULL,
    "versionId" TEXT NOT NULL,
    "bookNumber" INTEGER NOT NULL,
    "chapter" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "verses" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnlineBibleChapter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OnlineBibleChapter_versionId_idx" ON "OnlineBibleChapter"("versionId");

-- CreateIndex
CREATE UNIQUE INDEX "OnlineBibleChapter_versionId_bookNumber_chapter_key" ON "OnlineBibleChapter"("versionId", "bookNumber", "chapter");
