-- Video search reads timestamped Transcription.content and stores chunks in Upstash.
-- Unexpected database dependencies must stop this migration.
SET lock_timeout = '5s';
DROP TABLE IF EXISTS "VideoSentence";
