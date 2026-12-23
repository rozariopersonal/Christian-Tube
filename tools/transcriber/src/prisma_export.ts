import type pg from 'pg';

export const EXPORT_BATCH_SIZE = 100;
const CHANNELS = [
  'UCpZG4Vl2tqg5cIfGMocI2Ag',
  'UCL8wQnv6qB7rZtEYfY3vPtw',
  'UCPPkrC9R5ED2R2JRTaQgETw',
];

export function localPipelineUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return ['postgres:', 'postgresql:'].includes(u.protocol) &&
      ['db', 'christianapp-db', 'localhost', '127.0.0.1'].includes(u.hostname) &&
      (!u.port || u.port === '5432') && u.pathname === '/christiantube';
  } catch { return false; }
}

export function prismaDestinationUrl(value: string, expectedUser: string): boolean {
  try {
    const u = new URL(value);
    return ['postgres:', 'postgresql:'].includes(u.protocol) &&
      ['db.prisma.io', 'pooled.db.prisma.io'].includes(u.hostname) &&
      (!u.port || u.port === '5432') && u.pathname === '/postgres' &&
      Boolean(expectedUser && decodeURIComponent(u.username) === expectedUser);
  } catch { return false; }
}

export type ExportState = 'ready' | 'synced' | 'conflict' | 'missing_video';
export function classifyTranscript(hash: string, target?: { hash: string | null }): ExportState {
  if (!target) return 'missing_video';
  if (target.hash === null) return 'ready';
  return target.hash === hash ? 'synced' : 'conflict';
}

type Queryable = Pick<pg.Pool, 'query'> | pg.PoolClient;
type QueueRow = { videoId: string; hash: string };
type TargetRow = QueueRow & { hash: string | null };

export async function ensureExportQueue(local: Queryable): Promise<void> {
  await local.query(`CREATE TABLE IF NOT EXISTS "PrismaTranscriptExport" (
    "videoId" text PRIMARY KEY REFERENCES "Video"(id) ON DELETE CASCADE,
    hash text NOT NULL, state text NOT NULL DEFAULT 'pending'
      CHECK (state IN ('pending','ready','synced','conflict','missing_video')),
    "retryAfter" timestamptz, "updatedAt" timestamptz NOT NULL DEFAULT now()
  )`);
}

/** Discover completed local transcripts without reading or exporting sentence rows. */
export async function discoverExports(local: Queryable): Promise<void> {
  await local.query(`INSERT INTO "PrismaTranscriptExport" AS q ("videoId", hash)
    SELECT t."videoId", md5(t.content) FROM "Transcription" t
    JOIN "Video" v ON v.id=t."videoId"
    LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=t."videoId"
    WHERE v."channelId"=ANY($1::text[]) AND t.content <> ''
      AND COALESCE(s.transcription->>'status','completed')='completed'
    ON CONFLICT ("videoId") DO UPDATE SET hash=EXCLUDED.hash, state='pending',
      "retryAfter"=NULL, "updatedAt"=now()
    WHERE q.hash IS DISTINCT FROM EXCLUDED.hash`, [CHANNELS]);
}

async function targetRows(target: Queryable, ids: string[]): Promise<Map<string, TargetRow>> {
  const result = await target.query(`SELECT v.id AS "videoId", md5(t.content) AS hash
    FROM "Video" v LEFT JOIN "Transcription" t ON t."videoId"=v.id
    WHERE v.id=ANY($1::text[])`, [ids]);
  return new Map(result.rows.map((r: TargetRow) => [r.videoId, r]));
}

/** Read-only inventory, useful before enabling the exporter. */
export async function checkExports(local: Queryable, target: Queryable): Promise<Record<ExportState, number>> {
  const counts: Record<ExportState, number> = { ready: 0, synced: 0, conflict: 0, missing_video: 0 };
  let cursor: string | null = null;
  for (;;) {
    const result = await local.query(`SELECT t."videoId", md5(t.content) AS hash
      FROM "Transcription" t JOIN "Video" v ON v.id=t."videoId"
      LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=t."videoId"
      WHERE v."channelId"=ANY($1::text[]) AND t.content <> ''
        AND COALESCE(s.transcription->>'status','completed')='completed'
        AND ($2::text IS NULL OR t."videoId" > $2)
      ORDER BY t."videoId" LIMIT $3`, [CHANNELS, cursor, EXPORT_BATCH_SIZE]);
    const rows = result.rows as QueueRow[];
    if (!rows.length) return counts;
    const targets = await targetRows(target, rows.map(r => r.videoId));
    for (const row of rows) counts[classifyTranscript(row.hash, targets.get(row.videoId))]++;
    cursor = rows[rows.length - 1].videoId;
  }
}

async function setStates(local: Queryable, rows: (QueueRow & { state: ExportState })[]): Promise<void> {
  if (!rows.length) return;
  await local.query(`UPDATE "PrismaTranscriptExport" q SET state=x.state,
      "retryAfter"=CASE WHEN x.state='missing_video' THEN now()+interval '1 hour' ELSE NULL END,
      "updatedAt"=now()
    FROM jsonb_to_recordset($1::jsonb) AS x("videoId" text, hash text, state text)
    WHERE q."videoId"=x."videoId" AND q.hash=x.hash`, [JSON.stringify(rows)]);
}

/** Classify by hash first. Existing different production content is never overwritten. */
export async function classifyExports(local: Queryable, target: Queryable): Promise<void> {
  for (;;) {
    const result = await local.query(`SELECT "videoId", hash FROM "PrismaTranscriptExport"
      WHERE state='pending' OR (state='missing_video' AND "retryAfter" <= now())
      ORDER BY "updatedAt", "videoId" LIMIT $1`, [EXPORT_BATCH_SIZE]);
    const rows = result.rows as QueueRow[];
    if (!rows.length) return;
    const targets = await targetRows(target, rows.map(r => r.videoId));
    await setStates(local, rows.map(r => ({ ...r, state: classifyTranscript(r.hash, targets.get(r.videoId)) })));
  }
}

/** Insert only missing transcripts in full batches. A concurrent insert is left untouched. */
export async function exportFullBatches(local: Queryable, target: pg.Pool): Promise<number> {
  let inserted = 0;
  for (;;) {
    const result = await local.query(`SELECT q."videoId", q.hash, t.content, t.source,
        t."contentVersion", t."wordCount", t."segmentCount", t."maxSec",
        COALESCE(s.transcription->'detail','{}'::jsonb) AS detail
      FROM "PrismaTranscriptExport" q JOIN "Transcription" t ON t."videoId"=q."videoId"
      LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=q."videoId"
      WHERE q.state='ready' AND q.hash=md5(t.content)
      ORDER BY q."updatedAt", q."videoId" LIMIT $1`, [EXPORT_BATCH_SIZE]);
    const rows = result.rows as (QueueRow & Record<string, unknown>)[];
    if (rows.length < EXPORT_BATCH_SIZE) return inserted;
    const client = await target.connect();
    let states: (QueueRow & { state: ExportState })[];
    try {
      await client.query('BEGIN');
      const payload = JSON.stringify(rows);
      const added = await client.query(`INSERT INTO "Transcription"
          ("videoId",content,source,"contentVersion","wordCount","segmentCount","maxSec","createdAt","updatedAt")
        SELECT x."videoId",x.content,x.source,x."contentVersion",x."wordCount",x."segmentCount",x."maxSec",now(),now()
        FROM jsonb_to_recordset($1::jsonb) AS x("videoId" text,content text,source text,
          "contentVersion" int,"wordCount" int,"segmentCount" int,"maxSec" double precision)
        WHERE EXISTS (SELECT 1 FROM "Video" v WHERE v.id=x."videoId")
        ON CONFLICT ("videoId") DO NOTHING RETURNING "videoId"`, [payload]);
      const addedIds = new Set(added.rows.map((r: { videoId: string }) => r.videoId));
      const newRows = rows.filter(r => addedIds.has(r.videoId));
      if (newRows.length) {
        await client.query(`INSERT INTO "VideoPipelineStatus"
            ("videoId","contentVersion",transcription,chunk,"updatedAt")
          SELECT x."videoId",x."contentVersion",
            jsonb_build_object('status','completed','progress',100,'retryCount',0,'detail',x.detail,'lastError',null),
            '{"status":"pending","error":null,"retryCount":0}'::jsonb,now()
          FROM jsonb_to_recordset($1::jsonb) AS x("videoId" text,"contentVersion" int,detail jsonb)
          ON CONFLICT ("videoId") DO UPDATE SET "contentVersion"=EXCLUDED."contentVersion",
            transcription=EXCLUDED.transcription, chunk=EXCLUDED.chunk, "updatedAt"=now()`,
          [JSON.stringify(newRows)]);
      }
      const targets = await targetRows(client, rows.map(r => r.videoId));
      states = rows.map(r => ({ videoId: r.videoId, hash: r.hash,
        state: classifyTranscript(r.hash, targets.get(r.videoId)) }));
      await client.query('COMMIT');
      inserted += addedIds.size;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
    // If this fails, a retry recognizes the committed rows by hash.
    await setStates(local, states);
  }
}
