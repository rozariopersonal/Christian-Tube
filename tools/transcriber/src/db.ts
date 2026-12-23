import pg from 'pg';
import { VideoRow, TranscriberConfig, SentenceSegment } from './types.js';

const { Pool } = pg;

export function createDbPool(connectionString: string): pg.Pool {
  return new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30000,
  });
}

export async function ensureSchema(pool: pg.Pool): Promise<void> {
  const steps: [string, string][] = [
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
       );
       CREATE INDEX IF NOT EXISTS "VideoPipelineStatus_transcription_status_idx"
         ON "VideoPipelineStatus" ((transcription->>'status'))
         WHERE transcription->>'status' IN ('pending', 'failed');`,
    ],
    [
      "Local dirty video queue",
      `CREATE TABLE IF NOT EXISTS "local_dirty_videos" (
         "video_id" TEXT PRIMARY KEY,
         "is_rescue" BOOLEAN NOT NULL DEFAULT FALSE,
         "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
       );`,
    ],
    [
      "VideoSentence table",
      `CREATE TABLE IF NOT EXISTS "VideoSentence" (
         "id" TEXT NOT NULL PRIMARY KEY,
         "videoId" TEXT NOT NULL REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE,
         "ideaId" TEXT,
         "seq" INTEGER NOT NULL,
         "text" TEXT NOT NULL,
         "startSec" DOUBLE PRECISION NOT NULL,
         "endSec" DOUBLE PRECISION NOT NULL,
         "embeddingStatus" TEXT NOT NULL DEFAULT 'pending',
         "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         CONSTRAINT "VideoSentence_videoId_seq_key" UNIQUE ("videoId", "seq")
       );
       CREATE INDEX IF NOT EXISTS "VideoSentence_videoId_startSec_idx"
         ON "VideoSentence"("videoId", "startSec");
       CREATE INDEX IF NOT EXISTS "VideoSentence_embeddingStatus_idx"
         ON "VideoSentence"("embeddingStatus");`,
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
       );
       CREATE INDEX IF NOT EXISTS "Transcription_contentVersion_idx"
         ON "Transcription"("contentVersion");`,
    ],
    [
      "Transcript Neon outbox",
      `CREATE TABLE IF NOT EXISTS "TranscriptionNeonOutbox" (
         "videoId" TEXT NOT NULL PRIMARY KEY REFERENCES "Video"("id") ON DELETE CASCADE,
         "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
         "syncedAt" TIMESTAMP(3),
         "attemptCount" INTEGER NOT NULL DEFAULT 0,
         "lastError" TEXT
       );
       CREATE INDEX IF NOT EXISTS "TranscriptionNeonOutbox_pending_idx"
         ON "TranscriptionNeonOutbox" ("createdAt") WHERE "syncedAt" IS NULL;`,
    ],
  ];
  for (const [name, sql] of steps) {
    await pool.query(sql).catch((err: Error) => {
      throw new Error(`Could not ensure local ${name}: ${err.message}`);
    });
  }
}

export async function verifyLocalSchema(pool: pg.Pool): Promise<void> {
  const result = await pool.query(
    `SELECT to_regclass('"Video"') AS video_table,
            to_regclass('"Channel"') AS channel_table,
            to_regclass('"VideoSentence"') AS sentence_table`
  );
  const schema = result.rows[0];
  if (!schema?.video_table || !schema?.channel_table || !schema?.sentence_table) {
    throw new Error('Local database must contain Video, Channel, and VideoSentence tables before transcription starts');
  }
}

export async function releaseStaleProcessing(pool: pg.Pool): Promise<number> {
  try {
    const res = await pool.query(
      `UPDATE "VideoPipelineStatus"
       SET "transcription" = COALESCE("transcription", '{}'::jsonb) || '{"status":"pending"}'::jsonb,
           "updatedAt" = CURRENT_TIMESTAMP
       WHERE "transcription"->>'status' = 'processing'`
    );
    if ((res.rowCount ?? 0) > 0) {
      console.log(`[Transcriber DB] Released ${res.rowCount} stale processing video(s)`);
    }
    return res.rowCount ?? 0;
  } catch (err: any) {
    console.warn(`[Transcriber DB] releaseStaleProcessing warning: ${err.message}`);
    return 0;
  }
}

export async function fetchEligibleVideos(
  pool: pg.Pool,
  cfg: TranscriberConfig
): Promise<VideoRow[]> {
  const query = `
    SELECT v.id, v.title, v.description, v."audioUrl", v.duration, v."channelId",
           c.name AS "channelName", c.language AS "channelLanguage"
    FROM "Video" v
    JOIN "Channel" c ON c.id = v."channelId"
    LEFT JOIN "VideoPipelineStatus" s ON s."videoId" = v.id
    WHERE v."channelId" = ANY($1::text[])
      AND COALESCE(c."isActive", true) = true
      AND CASE
            WHEN v.duration ~ '^\\d+:\\d{2}:\\d{2}$'
              THEN split_part(v.duration, ':', 1)::bigint * 3600
                 + split_part(v.duration, ':', 2)::bigint * 60
                 + split_part(v.duration, ':', 3)::bigint
            WHEN v.duration ~ '^\\d+:\\d{2}$'
              THEN split_part(v.duration, ':', 1)::bigint * 60
                 + split_part(v.duration, ':', 2)::bigint
            ELSE 0
          END >= $2
      AND v.type = 'VIDEO'::"VideoType"
      AND COALESCE(v."mediaKind"::text, 'VIDEO') <> 'SONG'
      AND COALESCE(s.ingest->>'status', 'pending') = 'completed'
      AND v."audioUrl" IS NOT NULL
      AND COALESCE(s.transcription->>'status', 'pending') IN ('pending', 'failed')
      AND (NULLIF(s.transcription->>'retryCount', '')::integer IS NULL
           OR NULLIF(s.transcription->>'retryCount', '')::integer < $3)
      -- videoId is a non-null primary key. Build the completed set once per poll.
      AND v.id NOT IN (SELECT t."videoId" FROM "Transcription" t WHERE t.content <> '')
    ORDER BY array_position($4::text[], v."channelId"), v."publishedAt" ASC
    LIMIT $5;
  `;

  const res = await pool.query(query, [
    cfg.channelIds,
    cfg.minimumDurationSeconds,
    cfg.maxRetries,
    cfg.channelIds,
    cfg.batchLimit,
  ]);

  return res.rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    audioUrl: r.audioUrl,
    duration: r.duration,
    channelId: r.channelId,
    channelName: r.channelName,
    channelLanguage: r.channelLanguage,
  }));
}

export async function fetchOneVideo(
  pool: pg.Pool,
  videoId: string,
  cfg: TranscriberConfig
): Promise<VideoRow | null> {
  const res = await pool.query(
    `SELECT v.id, v.title, v.description, v."audioUrl", v.duration, v."channelId",
            c.name AS "channelName", c.language AS "channelLanguage"
     FROM "Video" v JOIN "Channel" c ON c.id=v."channelId"
     LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=v.id
     WHERE v.id=$1 AND v."channelId"=ANY($2::text[])
       AND COALESCE(c."isActive", true)=true
       AND CASE
             WHEN v.duration ~ '^\\d+:\\d{2}:\\d{2}$'
               THEN split_part(v.duration, ':', 1)::bigint * 3600 + split_part(v.duration, ':', 2)::bigint * 60 + split_part(v.duration, ':', 3)::bigint
             WHEN v.duration ~ '^\\d+:\\d{2}$'
               THEN split_part(v.duration, ':', 1)::bigint * 60 + split_part(v.duration, ':', 2)::bigint
             ELSE 0
           END >= $3
       AND COALESCE(v.type::text, 'VIDEO')='VIDEO'
       AND COALESCE(v."mediaKind"::text, 'VIDEO')!='SONG'
       AND COALESCE(s.ingest->>'status','pending')='completed'
       AND v."audioUrl" IS NOT NULL
       AND COALESCE(s.transcription->>'status','pending') IN ('pending','failed')
       AND (NULLIF(s.transcription->>'retryCount', '')::integer IS NULL OR NULLIF(s.transcription->>'retryCount', '')::integer < $4)
       AND NOT EXISTS (SELECT 1 FROM "Transcription" t WHERE t."videoId"=v.id AND t.content <> '')
     LIMIT 1`,
    [videoId, cfg.channelIds, cfg.minimumDurationSeconds, cfg.maxRetries]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    audioUrl: r.audioUrl,
    duration: r.duration,
    channelId: r.channelId,
    channelName: r.channelName,
    channelLanguage: r.channelLanguage,
  };
}

export async function markProcessing(pool: pg.Pool, videoId: string): Promise<void> {
  await pool.query(
    `INSERT INTO "VideoPipelineStatus" ("videoId", "transcription", "updatedAt")
     VALUES ($1, $2::jsonb, CURRENT_TIMESTAMP)
     ON CONFLICT ("videoId") DO UPDATE SET
       "transcription" = COALESCE("VideoPipelineStatus"."transcription", '{}'::jsonb) || EXCLUDED."transcription",
       "updatedAt" = CURRENT_TIMESTAMP`,
    [videoId, JSON.stringify({ status: 'processing', progress: 5, lastError: null })]
  );
}

export async function updateProgress(
  pool: pg.Pool,
  videoId: string,
  progress: number
): Promise<void> {
  const safe = Math.min(99, Math.max(1, Math.round(progress)));
  await pool.query(
    `INSERT INTO "VideoPipelineStatus" ("videoId", "transcription", "updatedAt")
     VALUES ($1, jsonb_build_object('progress', $2::integer), CURRENT_TIMESTAMP)
     ON CONFLICT ("videoId") DO UPDATE SET
       "transcription" = COALESCE("VideoPipelineStatus"."transcription", '{}'::jsonb) || jsonb_build_object('progress', $2::integer),
       "updatedAt" = CURRENT_TIMESTAMP`,
    [videoId, safe]
  );
}

export interface TranscriptionRow {
  videoId: string;
  transcript: string;
  source: string;
  contentVersion: number;
  wordCount: number | null;
  segmentCount: number | null;
  maxSec: number | null;
}

export function transcriptionRowFromItem(item: BatchCompletedItem): TranscriptionRow {
  return {
    videoId: item.videoId,
    transcript: item.transcript,
    source: item.detail.source || 'parakeet',
    contentVersion: item.contentVersion,
    wordCount: item.detail.wordCount ?? null,
    segmentCount: item.detail.segmentCount ?? null,
    maxSec: item.detail.maxSec ?? null,
  };
}

export async function upsertTranscription(pool: pg.Pool, row: TranscriptionRow): Promise<void> {
  await pool.query(
    `INSERT INTO "Transcription" ("videoId", "content", "source", "contentVersion", "wordCount", "segmentCount", "maxSec", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
     ON CONFLICT ("videoId") DO UPDATE SET
       "content" = EXCLUDED."content",
       "source" = EXCLUDED."source",
       "contentVersion" = EXCLUDED."contentVersion",
       "wordCount" = EXCLUDED."wordCount",
       "segmentCount" = EXCLUDED."segmentCount",
       "maxSec" = EXCLUDED."maxSec",
       "updatedAt" = CURRENT_TIMESTAMP`,
    [row.videoId, row.transcript, row.source, row.contentVersion, row.wordCount, row.segmentCount, row.maxSec]
  );
}

export async function hasTranscription(
  pool: pg.Pool,
  videoId: string,
  contentVersion: number
): Promise<{ transcript: string | null; source: string | null }> {
  const res = await pool.query(
    `SELECT "content", "source", "contentVersion"
     FROM "Transcription"
     WHERE "videoId" = $1
       AND "contentVersion" >= $2
       AND "content" <> ''
     LIMIT 1`,
    [videoId, contentVersion]
  );
  if (res.rows.length === 0) return { transcript: null, source: null };
  return {
    transcript: res.rows[0].content as string,
    source: res.rows[0].source as string | null,
  };
}

export async function markCompleted(
  pool: pg.Pool,
  videoId: string,
  transcript: string,
  detail: Record<string, any>,
  contentVersion: number
): Promise<void> {
  await upsertTranscription(pool, {
    videoId,
    transcript,
    source: detail.source || 'parakeet',
    contentVersion,
    wordCount: detail.wordCount ?? null,
    segmentCount: detail.segmentCount ?? null,
    maxSec: detail.maxSec ?? null,
  });

  await pool.query(
    `INSERT INTO "VideoPipelineStatus" ("videoId", "contentVersion", "transcription", "chunk", "updatedAt")
     VALUES ($1, $2, $3::jsonb, $4::jsonb, CURRENT_TIMESTAMP)
     ON CONFLICT ("videoId") DO UPDATE SET
       "contentVersion" = EXCLUDED."contentVersion",
       "transcription" = COALESCE("VideoPipelineStatus"."transcription", '{}'::jsonb) || EXCLUDED."transcription",
       "chunk" = COALESCE("VideoPipelineStatus"."chunk", '{}'::jsonb) || EXCLUDED."chunk",
       "updatedAt" = CURRENT_TIMESTAMP`,
    [
      videoId,
      contentVersion,
      JSON.stringify({ status: 'completed', progress: 100, retryCount: 0, detail, lastError: null }),
      JSON.stringify({ status: 'pending', error: null, retryCount: 0 }),
    ]
  );
}

export async function markFailed(
  pool: pg.Pool,
  videoId: string,
  error: string
): Promise<void> {
  await pool.query(
    `INSERT INTO "VideoPipelineStatus" ("videoId", "transcription", "updatedAt")
     VALUES ($1, jsonb_build_object('status', 'failed', 'lastError', $2::text, 'retryCount', 1), CURRENT_TIMESTAMP)
     ON CONFLICT ("videoId") DO UPDATE SET
       "transcription" = jsonb_build_object(
         'status', 'failed',
         'lastError', $2::text,
         'retryCount', COALESCE(NULLIF("VideoPipelineStatus"."transcription"->>'retryCount', '')::integer, 0) + 1),
       "updatedAt" = CURRENT_TIMESTAMP`,
    [videoId, error.slice(0, 2000)]
  );
}

export interface BatchCompletedItem {
  videoId: string;
  transcript: string;
  detail: Record<string, any>;
  contentVersion: number;
  segments?: SentenceSegment[];
}

export interface BatchSkippedItem {
  videoId: string;
  reason?: string;
  channelLanguage?: string | null;
  status?: 'skipped_non_english' | 'language_review';
  languageSamples?: unknown[];
  contentVersion: number;
}

export async function batchSaveSentences(
  pool: Pick<pg.Pool, 'query'> | pg.PoolClient,
  items: { videoId: string; segments?: SentenceSegment[] }[]
): Promise<number> {
  const allSentences: { id: string; videoId: string; seq: number; text: string; start: number; end: number }[] = [];
  for (const item of items) {
    if (!item.segments || item.segments.length === 0) continue;
    item.segments.forEach((seg, seq) => {
      allSentences.push({
        id: `${item.videoId}_s${seq}`,
        videoId: item.videoId,
        seq,
        text: seg.text,
        start: seg.start,
        end: seg.end,
      });
    });
  }
  if (allSentences.length === 0) return 0;

  const CHUNK_SIZE = 400;
  for (let i = 0; i < allSentences.length; i += CHUNK_SIZE) {
    const chunk = allSentences.slice(i, i + CHUNK_SIZE);
    const valuePlaceholders: string[] = [];
    const params: any[] = [];
    chunk.forEach((s, idx) => {
      const base = idx * 6;
      valuePlaceholders.push(`($${base + 1}, $${base + 2}, $${base + 3}::integer, $${base + 4}, $${base + 5}::double precision, $${base + 6}::double precision, 'pending')`);
      params.push(s.id, s.videoId, s.seq, s.text, s.start, s.end);
    });

    const sql = `
      INSERT INTO "VideoSentence" ("id", "videoId", "seq", "text", "startSec", "endSec", "embeddingStatus")
      VALUES ${valuePlaceholders.join(',\n')}
      ON CONFLICT ("videoId", "seq") DO UPDATE SET
        "text" = EXCLUDED."text",
        "startSec" = EXCLUDED."startSec",
        "endSec" = EXCLUDED."endSec",
        "embeddingStatus" = 'pending';
    `;
    await pool.query(sql, params);
  }
  return allSentences.length;
}

export async function batchMarkCompleted(
  pool: Pick<pg.Pool, 'query'> | pg.PoolClient,
  items: BatchCompletedItem[]
): Promise<number> {
  if (items.length === 0) return 0;

  const rows = items.map(transcriptionRowFromItem);

  // 1. Upsert transcripts into the Transcription table (multi-row)
  const transValuePlaceholders: string[] = [];
  const transParams: any[] = [];
  rows.forEach((row, idx) => {
    const base = idx * 7;
    transValuePlaceholders.push(
      `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}::integer, $${base + 5}::integer, $${base + 6}::integer, $${base + 7}::double precision, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
    );
    transParams.push(
      row.videoId,
      row.transcript,
      row.source,
      row.contentVersion,
      row.wordCount,
      row.segmentCount,
      row.maxSec
    );
  });

  await pool.query(
    `INSERT INTO "Transcription" ("videoId", "content", "source", "contentVersion", "wordCount", "segmentCount", "maxSec", "createdAt", "updatedAt")
     VALUES ${transValuePlaceholders.join(', ')}
     ON CONFLICT ("videoId") DO UPDATE SET
       "content" = EXCLUDED."content",
       "source" = EXCLUDED."source",
       "contentVersion" = EXCLUDED."contentVersion",
       "wordCount" = EXCLUDED."wordCount",
       "segmentCount" = EXCLUDED."segmentCount",
       "maxSec" = EXCLUDED."maxSec",
       "updatedAt" = CURRENT_TIMESTAMP`,
    transParams
  );

  // 2. Batch upsert per-video pipeline status (transcription + chunk + contentVersion)
  const valuePlaceholders: string[] = [];
  const params: any[] = [];

  items.forEach((item, idx) => {
    const base = idx * 4;
    valuePlaceholders.push(
      `($${base + 1}, $${base + 2}::integer, $${base + 3}::jsonb, $${base + 4}::jsonb, CURRENT_TIMESTAMP)`
    );
    params.push(
      item.videoId,
      item.contentVersion,
      JSON.stringify({
        status: 'completed',
        progress: 100,
        retryCount: 0,
        detail: item.detail,
        lastError: null,
      }),
      JSON.stringify({ status: 'pending', error: null, retryCount: 0 })
    );
  });

  await pool.query(
    `INSERT INTO "VideoPipelineStatus" ("videoId", "contentVersion", "transcription", "chunk", "updatedAt")
     VALUES ${valuePlaceholders.join(', ')}
     ON CONFLICT ("videoId") DO UPDATE SET
       "contentVersion" = EXCLUDED."contentVersion",
       "transcription" = COALESCE("VideoPipelineStatus"."transcription", '{}'::jsonb) || EXCLUDED."transcription",
       "chunk" = COALESCE("VideoPipelineStatus"."chunk", '{}'::jsonb) || EXCLUDED."chunk",
       "updatedAt" = CURRENT_TIMESTAMP`,
    params
  );

  return items.length;
}

export async function batchMarkSkipped(
  pool: pg.Pool,
  items: BatchSkippedItem[]
): Promise<number> {
  if (items.length === 0) return 0;

  const valuePlaceholders: string[] = [];
  const params: any[] = [];

  items.forEach((item, idx) => {
    const base = idx * 4;
    const detail = {
      skipped: true,
      reason: item.reason,
      channelLanguage: item.channelLanguage,
      languageSamples: item.languageSamples,
    };
    valuePlaceholders.push(
      `($${base + 1}, $${base + 2}::integer, $${base + 3}::jsonb, $${base + 4}::jsonb, CURRENT_TIMESTAMP)`
    );
    params.push(
      item.videoId,
      item.contentVersion,
      JSON.stringify({
        status: item.status || 'skipped_non_english',
        progress: 100,
        retryCount: 0,
        detail,
        lastError: null,
      }),
      JSON.stringify({ status: 'pending', error: null, retryCount: 0 })
    );
  });

  await pool.query(
    `INSERT INTO "VideoPipelineStatus" ("videoId", "contentVersion", "transcription", "chunk", "updatedAt")
     VALUES ${valuePlaceholders.join(', ')}
     ON CONFLICT ("videoId") DO UPDATE SET
       "contentVersion" = EXCLUDED."contentVersion",
       "transcription" = COALESCE("VideoPipelineStatus"."transcription", '{}'::jsonb) || EXCLUDED."transcription",
       "chunk" = COALESCE("VideoPipelineStatus"."chunk", '{}'::jsonb) || EXCLUDED."chunk",
       "updatedAt" = CURRENT_TIMESTAMP`,
    params
  );

  return items.length;
}

/** Save locally, optionally omitting legacy sentence rows and the Neon outbox. */
export async function saveCompletedLocally(
  pool: pg.Pool,
  item: BatchCompletedItem,
  transcriptOnly = false,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (!transcriptOnly) await batchSaveSentences(client, [item]);
    await batchMarkCompleted(client, [item]);
    if (transcriptOnly) {
      await client.query('COMMIT');
      return;
    }
    await client.query(
      `INSERT INTO "TranscriptionNeonOutbox" ("videoId", "createdAt", "syncedAt", "attemptCount", "lastError")
       VALUES ($1, CURRENT_TIMESTAMP, NULL, 0, NULL)
       ON CONFLICT ("videoId") DO UPDATE SET "syncedAt"=NULL, "lastError"=NULL`,
      [item.videoId]
    );
    await client.query(
      `INSERT INTO "local_dirty_videos" ("video_id", "is_rescue", "updated_at")
       VALUES ($1, FALSE, NOW())
       ON CONFLICT ("video_id") DO UPDATE SET "updated_at" = NOW()`,
      [item.videoId]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function saveProductionBatch(pool: pg.Pool, items: BatchCompletedItem[]): Promise<void> {
  if (!items.length) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Production uses timestamped Transcription.content for Upstash indexing.
    await batchMarkCompleted(client, items);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function countPendingNeonTranscripts(pool: pg.Pool): Promise<number> {
  const result = await pool.query(
    `SELECT count(*)::integer AS count FROM "TranscriptionNeonOutbox" WHERE "syncedAt" IS NULL`
  );
  return Number(result.rows[0]?.count || 0);
}

export async function fetchNeonTranscriptBatch(
  pool: pg.Pool,
  limit: number
): Promise<BatchCompletedItem[]> {
  const result = await pool.query(
    `SELECT t."videoId", t."content", t."source", t."contentVersion", t."wordCount", t."segmentCount", t."maxSec",
            COALESCE(s."transcription"->'detail', '{}'::jsonb) AS detail
     FROM "TranscriptionNeonOutbox" o
     JOIN "Transcription" t ON t."videoId"=o."videoId"
     LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=o."videoId"
     WHERE o."syncedAt" IS NULL
     ORDER BY o."createdAt" ASC, o."videoId" ASC
     LIMIT $1`,
    [Math.min(100, Math.max(1, Math.trunc(limit)))]
  );
  if (result.rows.length === 0) return [];

  const videoIds = result.rows.map((row) => row.videoId as string);
  const sentenceResult = await pool.query(
    `SELECT "videoId", "seq", "text", "startSec", "endSec"
     FROM "VideoSentence" WHERE "videoId"=ANY($1::text[]) ORDER BY "videoId", "seq"`,
    [videoIds]
  );
  const byVideo = new Map<string, SentenceSegment[]>();
  for (const row of sentenceResult.rows) {
    const segments = byVideo.get(row.videoId) || [];
    segments.push({ start: Number(row.startSec), end: Number(row.endSec), text: row.text });
    byVideo.set(row.videoId, segments);
  }

  return result.rows.map((row) => ({
    videoId: row.videoId,
    transcript: row.content,
    detail: {
      ...(typeof row.detail === 'string' ? JSON.parse(row.detail) : row.detail),
      source: row.source,
      contentVersion: row.contentVersion,
      wordCount: row.wordCount,
      segmentCount: row.segmentCount,
      maxSec: row.maxSec,
    },
    contentVersion: Number(row.contentVersion),
    segments: byVideo.get(row.videoId) || [],
  }));
}

export async function markNeonTranscriptBatchSynced(
  pool: pg.Pool,
  videoIds: string[]
): Promise<void> {
  if (videoIds.length === 0) return;
  await pool.query(
    `UPDATE "TranscriptionNeonOutbox"
     SET "syncedAt"=CURRENT_TIMESTAMP, "lastError"=NULL
     WHERE "videoId"=ANY($1::text[])`,
    [videoIds]
  );
}

export async function recordNeonTranscriptBatchFailure(
  pool: pg.Pool,
  videoIds: string[],
  error: string
): Promise<void> {
  if (videoIds.length === 0) return;
  await pool.query(
    `UPDATE "TranscriptionNeonOutbox"
     SET "attemptCount"="attemptCount"+1, "lastError"=$2
     WHERE "videoId"=ANY($1::text[]) AND "syncedAt" IS NULL`,
    [videoIds, error.slice(0, 2000)]
  );
}

