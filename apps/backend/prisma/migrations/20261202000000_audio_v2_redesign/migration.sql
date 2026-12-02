-- Audio v2 Redesign Migration
-- Drops speaker classification on AudioSeries/AudioTrack (and scrubs audio rows in UserPlayback),
-- adds structured Audio v2 metadata & AudioEditorialCollection,
-- extends UserPreference with audio playback settings,
-- and generalizes UserPlaylistItem to support both video and audio items cleanly.

-- DropIndex (speaker B-tree and pg_trgm GIN indexes)
DROP INDEX IF EXISTS "AudioSeries_speaker_idx";
DROP INDEX IF EXISTS "AudioSeries_speaker_trgm_idx";
DROP INDEX IF EXISTS "AudioTrack_speaker_idx";
DROP INDEX IF EXISTS "AudioTrack_speaker_trgm_idx";

-- AlterTable: AudioSeries
ALTER TABLE "AudioSeries"
    DROP COLUMN IF EXISTS "speaker",
    ADD COLUMN IF NOT EXISTS "collectionType" TEXT NOT NULL DEFAULT 'series',
    ADD COLUMN IF NOT EXISTS "contentKinds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS "languages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS "topics" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS "metadataHash" TEXT;

-- AlterTable: AudioTrack
ALTER TABLE "AudioTrack"
    DROP COLUMN IF EXISTS "speaker",
    ADD COLUMN IF NOT EXISTS "sequence" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "contentKind" TEXT NOT NULL DEFAULT 'other',
    ADD COLUMN IF NOT EXISTS "teachingSubtype" TEXT,
    ADD COLUMN IF NOT EXISTS "languages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS "topics" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS "scriptureReferences" JSONB,
    ADD COLUMN IF NOT EXISTS "downloadAllowed" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS "seekable" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS "alignmentOffsetSeconds" INTEGER,
    ADD COLUMN IF NOT EXISTS "metadataHash" TEXT;

-- CreateIndex: AudioTrack
CREATE INDEX IF NOT EXISTS "AudioTrack_seriesId_sequence_idx"
    ON "AudioTrack"("seriesId", "sequence");
CREATE INDEX IF NOT EXISTS "AudioTrack_youtubeVideoId_idx"
    ON "AudioTrack"("youtubeVideoId");
CREATE INDEX IF NOT EXISTS "AudioTrack_contentKind_publishedAt_idx"
    ON "AudioTrack"("contentKind", "publishedAt" DESC);

-- CreateTable: AudioEditorialCollection
CREATE TABLE IF NOT EXISTS "AudioEditorialCollection" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "artwork" TEXT,
    "memberEntityType" TEXT NOT NULL,
    "memberIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "languages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "rank" INTEGER NOT NULL DEFAULT 0,
    "revision" TEXT NOT NULL DEFAULT '1',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AudioEditorialCollection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: AudioEditorialCollection
CREATE INDEX IF NOT EXISTS "AudioEditorialCollection_isActive_rank_idx"
    ON "AudioEditorialCollection"("isActive", "rank");

-- AlterTable: UserPreference
ALTER TABLE "UserPreference"
    ADD COLUMN IF NOT EXISTS "audioNavigationPlayback" TEXT DEFAULT 'keepPlaying',
    ADD COLUMN IF NOT EXISTS "audioPlaybackSpeed" DOUBLE PRECISION DEFAULT 1.0,
    ADD COLUMN IF NOT EXISTS "audioHistoryClearBefore" BIGINT,
    ADD COLUMN IF NOT EXISTS "videoBackgroundAudioHandoff" BOOLEAN DEFAULT true;

-- AlterTable: UserPlaylistItem (generalize for video + audio with zero data loss)
ALTER TABLE "UserPlaylistItem"
    ADD COLUMN IF NOT EXISTS "mediaType" TEXT NOT NULL DEFAULT 'video',
    ALTER COLUMN "videoId" DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS "audioTrackId" TEXT;

-- CreateIndex: UserPlaylistItem
CREATE UNIQUE INDEX IF NOT EXISTS "UserPlaylistItem_playlistId_audioTrackId_key"
    ON "UserPlaylistItem"("playlistId", "audioTrackId");
CREATE INDEX IF NOT EXISTS "UserPlaylistItem_audioTrackId_idx"
    ON "UserPlaylistItem"("audioTrackId");

-- Scrub legacy audio speaker metadata from UserPlayback
UPDATE "UserPlayback" SET "speaker" = NULL WHERE "mediaType" = 'audio';
