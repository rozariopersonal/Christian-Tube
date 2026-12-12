import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import axios from 'axios';
import { PrismaService } from '../prisma/prisma.service';
import { asReadOnlyPostgresUrl } from '../prisma/read-only-postgres-url';

export type PipelineWorker = 'youtube-processor' | 'transcriber' | 'transcript-chunker';

type QueryResult<T> = { ok: true; data: T } | { ok: false; error: string };
type CountRow = Record<string, string | number | bigint | null>;

const DEFAULT_TRANSCRIPTION_CHANNEL_IDS = [
  'UCpZG4Vl2tqg5cIfGMocI2Ag', // CFC India
  'UCL8wQnv6qB7rZtEYfY3vPtw', // River of Life Christian Fellowship
  'UCPPkrC9R5ED2R2JRTaQgETw', // NCCF Church
];

const TRANSCRIBER_SCOPE = `
  v."channelId" = ANY($1::text[])
  AND COALESCE(c."isActive", true) = true
  AND CASE
    WHEN v.duration ~ '^[0-9]+:[0-9]{2}:[0-9]{2}$' THEN split_part(v.duration, ':', 1)::bigint * 3600 + split_part(v.duration, ':', 2)::bigint * 60 + split_part(v.duration, ':', 3)::bigint
    WHEN v.duration ~ '^[0-9]+:[0-9]{2}$' THEN split_part(v.duration, ':', 1)::bigint * 60 + split_part(v.duration, ':', 2)::bigint
    ELSE 0
  END >= $2
  AND COALESCE(v.type::text, 'VIDEO') = 'VIDEO'
  AND COALESCE(v."mediaKind"::text, 'VIDEO') <> 'SONG'
`;

const TRANSCRIBER_ELIGIBILITY = `
  ${TRANSCRIBER_SCOPE}
  AND COALESCE(s.ingest->>'status', 'pending') = 'completed'
  AND v."audioUrl" IS NOT NULL
  AND COALESCE(s.transcription->>'status', 'pending') IN ('pending', 'failed')
  AND (NULLIF(s.transcription->>'retryCount', '')::integer IS NULL OR NULLIF(s.transcription->>'retryCount', '')::integer < $3)
  AND NOT EXISTS (SELECT 1 FROM "Transcription" t WHERE t."videoId" = v.id AND length(t.content) > 0)
`;

@Injectable()
export class AdminPipelineDashboardService implements OnModuleDestroy {
  private readonly logger = new Logger(AdminPipelineDashboardService.name);
  private readonly localDb: PrismaClient | null;
  private readonly transcriptionChannelIds: string[];
  private readonly minTranscriptionDurationSeconds: number;
  private readonly maxRetries: number;

  constructor(
    private readonly neon: PrismaService,
    config: ConfigService,
  ) {
    const localUrl = config.get<string>('localDatabaseUrl') || process.env.LOCAL_DATABASE_URL;
    this.localDb = localUrl
      ? new PrismaClient({ datasources: { db: { url: asReadOnlyPostgresUrl(localUrl) } } })
      : null;
    this.transcriptionChannelIds = (process.env.TRANSCRIPTION_CHANNEL_IDS || DEFAULT_TRANSCRIPTION_CHANNEL_IDS.join(','))
      .split(',').map((id) => id.trim()).filter(Boolean);
    this.minTranscriptionDurationSeconds = Math.max(1800, Number(process.env.MIN_TRANSCRIPTION_DURATION_SECONDS || 1800));
    this.maxRetries = Math.max(1, Number(process.env.MAX_RETRIES || 3));
  }

  async onModuleDestroy() {
    await this.localDb?.$disconnect();
  }

  async getOverview() {
    const [local, neon, upstash] = await Promise.all([
      this.localOverview(),
      this.neonOverview(),
      this.upstashOverview(),
    ]);
    const localData = local.ok ? local.data : null;
    const neonData = neon.ok ? neon.data : null;
    return {
      snapshotAt: new Date().toISOString(),
      sources: {
        local: source(local, 'Local PostgreSQL is not configured for this backend.'),
        neon: source(neon, 'Neon pipeline data could not be queried.'),
        upstash: source(upstash, 'Upstash account/index usage is not configured.'),
      },
      totals: {
        videos: localData?.videos ?? null,
        neonVideos: neonData?.videos ?? null,
        audioUploaded: localData?.audioUploaded ?? null,
        streamResolved: localData?.streamResolved ?? null,
        streamAwaiting: localData?.streamAwaiting ?? null,
        transcriptionCompleted: localData?.transcriberCompleted ?? null,
        transcriptionPending: localData?.transcriberEligible ?? null,
        transcriptionFailed: localData?.transcriberFailed ?? null,
        transcriptionProcessing: localData?.transcriberProcessing ?? null,
        transcriptionScopeVideos: localData?.transcriberScopeVideos ?? null,
        chunkCompleted: localData?.chunkerCompleted ?? null,
        chunkPending: localData?.chunkerQueue ?? null,
        chunkFailed: localData?.chunkerFailed ?? null,
        chunkRowsCompleted: localData?.chunkRowsCompleted ?? null,
        chunkRowsPending: localData?.chunkRowsPending ?? null,
        chunkRowsFailed: localData?.chunkRowsFailed ?? null,
        dirtyToNeon: localData?.dirtyToNeon ?? null,
        vectorCount: upstash.ok ? upstash.data.vectorCount : null,
      },
      workers: {
        youtubeProcessor: {
          status: localData ? 'queue data available' : 'unavailable',
          queue: localData?.youtubeQueue ?? null,
          processing: localData?.youtubeProcessing ?? null,
          failed: localData?.youtubeFailed ?? null,
          failedExhausted: localData?.youtubeFailedExhausted ?? null,
          dead: localData?.youtubeDead ?? null,
          ignored: localData?.youtubeIgnored ?? null,
          completed: localData?.youtubeCompleted ?? null,
          dirtyToNeon: localData?.dirtyToNeon ?? null,
          note: 'Queue and audio status come from local PostgreSQL. Neon is a batched replica.',
        },
        transcriber: {
          status: localData ? 'queue data available' : 'unavailable',
          queue: localData?.transcriberEligible ?? null,
          processing: localData?.transcriberProcessing ?? null,
          failed: localData?.transcriberFailed ?? null,
          completed: localData?.transcriberCompleted ?? null,
          eligible: localData?.transcriberEligible ?? null,
          waitingForAudio: localData?.transcriberWaitingForAudio ?? null,
          scopeVideos: localData?.transcriberScopeVideos ?? null,
          languageReview: localData?.transcriberLanguageReview ?? null,
          skipped: localData?.transcriberSkipped ?? null,
          savedLocally: localData?.transcriberSavedLocally ?? null,
          savedNotCompleted: localData?.transcriberSavedNotCompleted ?? null,
          syncPending: localData?.transcriberSyncPending ?? null,
          syncSynced: localData?.transcriberSyncSynced ?? null,
          syncErrors: localData?.transcriberSyncErrors ?? null,
          note: `Local DB · CFC India, RLCF, NCCF · ≥30 minutes · English only · ${localData?.transcriberSyncPending ?? '—'} transcripts waiting for Neon sync.`,
        },
        transcriptChunker: {
          status: localData?.chunkerAvailable ? 'queue data available' : 'not initialized',
          queue: localData?.chunkerQueue ?? null,
          processing: localData?.chunkerProcessing ?? null,
          completed: localData?.chunkerCompleted ?? null,
          failed: localData?.chunkerFailed ?? null,
          chunksPending: localData?.chunkRowsPending ?? null,
          chunksCompleted: localData?.chunkRowsCompleted ?? null,
          chunksFailed: localData?.chunkRowsFailed ?? null,
          dailyOperations: localData?.chunkerDailyOperations ?? null,
          dailyBudget: localData?.chunkerDailyBudget ?? 5000,
          note: 'Reads transcripts from local PostgreSQL; chunks and vectors go directly to Upstash.',
        },
      },
      storage: {
        localBytes: localData?.databaseBytes ?? null,
        neonBytes: neonData?.databaseBytes ?? null,
        upstashBytes: upstash.ok ? upstash.data.storageBytes : null,
      },
      workerMemory: {
        available: false,
        note: 'Worker container memory is not currently exported to the backend.',
      },
      costs: upstash.ok ? upstash.data.costs : null,
      channelCounts: mergeChannelCounts(localData?.channels ?? [], neonData?.channels ?? []),
      neonSnapshot: neonData ? {
        videos: neonData.videos,
        transcriptionCompleted: neonData.transcriptionCompleted,
        transcriptionPending: neonData.transcriptionPending,
        transcriptionFailed: neonData.transcriptionFailed,
        transcriptionProcessing: neonData.transcriptionProcessing,
        transcriptionLanguageReview: neonData.transcriptionLanguageReview,
        transcriptionSkipped: neonData.transcriptionSkipped,
        streamResolved: neonData.streamResolved,
        streamAwaiting: neonData.streamAwaiting,
      } : null,
      upstash: upstash.ok ? {
        indexName: upstash.data.indexName,
        namespace: upstash.data.namespace,
        vectorCount: upstash.data.vectorCount,
        storageBytes: upstash.data.storageBytes,
        monthlyUpdates: upstash.data.monthlyUpdates,
        monthlyQueries: upstash.data.monthlyQueries,
        vectorScope: upstash.data.vectorScope,
      } : null,
      caveats: [
        'Queue data availability does not prove a worker process is running; worker heartbeats and container memory are not instrumented.',
        'Each worker has its own ordered queue; there is no single cross-worker FIFO order.',
        'Upstash Vector counts are index-wide and may include namespaces other than video-chunks.',
        'Local-to-Neon synchronization remains batched at 100 dirty videos.',
        'Worker queue and production Neon counts come from different databases; local-to-Neon synchronization can make per-channel totals differ.',
        'Transcriber queue is local and uses the configured channel allowlist, 30-minute duration, English-language and saved-transcript rules. Language review and non-English skips are separate.',
        'Upstash month-end cost is a straight-line estimate from month-to-date usage, not a billing quote.',
      ],
    };
  }

  async getQueue(worker: PipelineWorker, limit: number, offset: number) {
    const db = worker === 'youtube-processor' || worker === 'transcriber' || worker === 'transcript-chunker' ? this.localDb : this.neon;
    if (!db) return { worker, available: false, items: [], total: null, limit, offset };
    try {
      const items = await this.fetchQueue(db, worker, limit, offset);
      const total = await this.countQueue(db, worker);
      return { worker, available: true, items: jsonSafe(items), total: numberValue(total?.count), limit, offset };
    } catch (error) {
      this.logger.warn(`Pipeline queue query failed for ${worker}: ${errorMessage(error)}`);
      return { worker, available: false, items: [], total: null, limit, offset, error: 'Queue query unavailable.' };
    }
  }

  async getTranscriberReviewQueue(limit: number, offset: number) {
    if (!this.localDb) return { available: false, items: [], total: null, limit, offset };
    try {
      const [items, count] = await Promise.all([
        this.localDb.$queryRawUnsafe<any[]>(`
          SELECT v.id, v.title, COALESCE(v."channelName", c.name, 'Unknown') AS "channelName",
            v.duration, v."publishedAt", s.transcription->'detail'->>'reason' AS reason
          FROM "Video" v
          JOIN "Channel" c ON c.id = v."channelId"
          JOIN "VideoPipelineStatus" s ON s."videoId" = v.id
          WHERE v."channelId" = ANY($1::text[])
            AND COALESCE(c."isActive", true) = true
            AND s.transcription->>'status' = 'language_review'
          ORDER BY array_position($1::text[], v."channelId"), s."updatedAt" DESC, v.id ASC
          LIMIT $2 OFFSET $3
        `, this.transcriptionChannelIds, limit, offset),
        this.localDb.$queryRawUnsafe<CountRow[]>(`
          SELECT COUNT(*) AS count
          FROM "Video" v
          JOIN "Channel" c ON c.id = v."channelId"
          JOIN "VideoPipelineStatus" s ON s."videoId" = v.id
          WHERE v."channelId" = ANY($1::text[])
            AND COALESCE(c."isActive", true) = true
            AND s.transcription->>'status' = 'language_review'
        `, this.transcriptionChannelIds),
      ]);
      return { available: true, items: jsonSafe(items), total: numberValue(count[0]?.count), limit, offset };
    } catch (error) {
      this.logger.warn(`Transcriber language-review list unavailable: ${errorMessage(error)}`);
      return { available: false, items: [], total: null, limit, offset, error: 'Language-review list unavailable.' };
    }
  }

  private async localOverview(): Promise<QueryResult<any>> {
    if (!this.localDb) return { ok: false, error: 'Local database URL is not configured.' };
    try {
      const [summary] = await this.localDb.$queryRawUnsafe<CountRow[]>(`
        SELECT
          COUNT(*) AS videos,
          COUNT(*) FILTER (WHERE NULLIF(BTRIM(v."audioUrl"), '') LIKE 'https://audio.com/%'
            OR EXISTS (SELECT 1 FROM "AudioTrack" at WHERE at."youtubeVideoId"=v.id AND NULLIF(BTRIM(at."audioUrl"),'') LIKE 'https://audio.com/%')) AS "audioUploaded",
          COUNT(*) FILTER (WHERE (NULLIF(BTRIM(v."audioUrl"),'') LIKE 'https://audio.com/%'
            OR EXISTS (SELECT 1 FROM "AudioTrack" at WHERE at."youtubeVideoId"=v.id AND NULLIF(BTRIM(at."audioUrl"),'') LIKE 'https://audio.com/%'))
            AND EXISTS (SELECT 1 FROM "AudioTrack" at WHERE at."youtubeVideoId"=v.id
              AND at."audioUrl" LIKE 'https://audio.com/%' AND NULLIF(BTRIM(at."streamUrl"),'') IS NOT NULL)) AS "streamResolved",
          COUNT(*) FILTER (WHERE (NULLIF(BTRIM(v."audioUrl"),'') LIKE 'https://audio.com/%'
            OR EXISTS (SELECT 1 FROM "AudioTrack" at WHERE at."youtubeVideoId"=v.id AND NULLIF(BTRIM(at."audioUrl"),'') LIKE 'https://audio.com/%'))
            AND NOT EXISTS (SELECT 1 FROM "AudioTrack" at WHERE at."youtubeVideoId"=v.id
              AND at."audioUrl" LIKE 'https://audio.com/%' AND NULLIF(BTRIM(at."streamUrl"),'') IS NOT NULL)) AS "streamAwaiting",
          COUNT(*) FILTER (WHERE s.ingest->>'status' = 'processing') AS "youtubeProcessing",
          COUNT(*) FILTER (WHERE s.ingest->>'status' = 'failed') AS "youtubeFailed",
          COUNT(*) FILTER (WHERE s.ingest->>'status' = 'dead') AS "youtubeDead",
          COUNT(*) FILTER (WHERE s.ingest->>'status' = 'ignored') AS "youtubeIgnored",
          COUNT(*) FILTER (WHERE s.ingest->>'status' = 'completed') AS "youtubeCompleted",
          pg_database_size(current_database()) AS "databaseBytes"
        FROM "Video" v
        LEFT JOIN "VideoPipelineStatus" s ON s."videoId" = v.id
        WHERE v.type::text <> 'SHORT' AND COALESCE(v."mediaKind"::text, 'VIDEO') <> 'SHORT'
      `);
      let dirtyToNeon: number | null = null;
      try {
        const [row] = await this.localDb.$queryRawUnsafe<CountRow[]>(`SELECT COUNT(*) AS count FROM "local_dirty_videos"`);
        dirtyToNeon = numberValue(row?.count);
      } catch { /* local sync queue is optional on older processor databases */ }
      let youtubeQueue: number | null = null;
      let youtubeFailedExhausted: number | null = null;
      try {
        const [row] = await this.localDb.$queryRawUnsafe<CountRow[]>(`
          SELECT
            COUNT(*) FILTER (WHERE ${youtubeProcessorEligibility('$1')}) AS "queue",
            COUNT(*) FILTER (WHERE s.ingest->>'status' = 'failed'
              AND COALESCE(NULLIF(s.ingest->>'retryCount','')::integer,0) >= $1
              AND COALESCE(NULLIF(s.ingest->>'lastRetryAt','')::date,CURRENT_DATE) >= CURRENT_DATE
            ) AS "failedExhausted"
          FROM "Video" v
          LEFT JOIN "Channel" c ON c.id=v."channelId"
          LEFT JOIN "VideoGroup" g ON g.id=v."groupId"
          LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=v.id
        `, this.maxRetries);
        youtubeQueue = numberValue(row?.queue);
        youtubeFailedExhausted = numberValue(row?.failedExhausted);
      } catch (error) {
        this.logger.warn(`Local YouTube queue unavailable: ${errorMessage(error)}`);
      }
      let transcriber: Record<string, number | null> = {
        transcriberEligible: null,
        transcriberProcessing: null,
        transcriberCompleted: null,
        transcriberFailed: null,
        transcriberWaitingForAudio: null,
        transcriberScopeVideos: null,
        transcriberLanguageReview: null,
        transcriberSkipped: null,
        transcriberSavedLocally: null,
        transcriberSavedNotCompleted: null,
        transcriberSyncPending: null,
        transcriberSyncSynced: null,
        transcriberSyncErrors: null,
      };
      try {
        const [row] = await this.localDb.$queryRawUnsafe<CountRow[]>(`
          SELECT
            COUNT(*) FILTER (WHERE ${TRANSCRIBER_ELIGIBILITY}) AS "transcriberEligible",
            COUNT(*) FILTER (WHERE ${TRANSCRIBER_SCOPE} AND s.transcription->>'status' = 'processing') AS "transcriberProcessing",
            COUNT(*) FILTER (WHERE ${TRANSCRIBER_SCOPE} AND s.transcription->>'status' = 'completed') AS "transcriberCompleted",
            COUNT(*) FILTER (WHERE ${TRANSCRIBER_SCOPE} AND s.transcription->>'status' = 'failed') AS "transcriberFailed",
            COUNT(*) FILTER (WHERE v."channelId" = ANY($1::text[]) AND COALESCE(c."isActive", true) = true
              AND CASE
                WHEN v.duration ~ '^[0-9]+:[0-9]{2}:[0-9]{2}$' THEN split_part(v.duration, ':', 1)::bigint * 3600 + split_part(v.duration, ':', 2)::bigint * 60 + split_part(v.duration, ':', 3)::bigint
                WHEN v.duration ~ '^[0-9]+:[0-9]{2}$' THEN split_part(v.duration, ':', 1)::bigint * 60 + split_part(v.duration, ':', 2)::bigint
                ELSE 0 END >= $2
              AND COALESCE(v.type::text, 'VIDEO') = 'VIDEO' AND COALESCE(v."mediaKind"::text, 'VIDEO') <> 'SONG'
              AND (COALESCE(s.ingest->>'status', 'pending') <> 'completed' OR v."audioUrl" IS NULL)
              AND NOT EXISTS (SELECT 1 FROM "Transcription" tx WHERE tx."videoId"=v.id AND length(tx.content)>0)) AS "transcriberWaitingForAudio",
            COUNT(*) FILTER (WHERE v."channelId" = ANY($1::text[]) AND COALESCE(c."isActive", true) = true
              AND CASE
                WHEN v.duration ~ '^[0-9]+:[0-9]{2}:[0-9]{2}$' THEN split_part(v.duration, ':', 1)::bigint * 3600 + split_part(v.duration, ':', 2)::bigint * 60 + split_part(v.duration, ':', 3)::bigint
                WHEN v.duration ~ '^[0-9]+:[0-9]{2}$' THEN split_part(v.duration, ':', 1)::bigint * 60 + split_part(v.duration, ':', 2)::bigint
                ELSE 0 END >= $2
              AND COALESCE(v.type::text, 'VIDEO') = 'VIDEO' AND COALESCE(v."mediaKind"::text, 'VIDEO') <> 'SONG') AS "transcriberScopeVideos",
            COUNT(*) FILTER (WHERE ${TRANSCRIBER_SCOPE} AND s.transcription->>'status' = 'language_review') AS "transcriberLanguageReview",
            COUNT(*) FILTER (WHERE ${TRANSCRIBER_SCOPE} AND s.transcription->>'status' = 'skipped_non_english') AS "transcriberSkipped"
          FROM "Video" v
          JOIN "Channel" c ON c.id = v."channelId"
          LEFT JOIN "VideoPipelineStatus" s ON s."videoId" = v.id
        `, this.transcriptionChannelIds, this.minTranscriptionDurationSeconds, this.maxRetries);
        transcriber = Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [key, numberValue(value)]));
      } catch (error) {
        this.logger.warn(`Local transcriber queue unavailable: ${errorMessage(error)}`);
      }
      try {
        const [row] = await this.localDb.$queryRawUnsafe<CountRow[]>(`
          SELECT
            (SELECT COUNT(*) FROM "Transcription" WHERE length(content) > 0) AS "transcriberSavedLocally",
            (SELECT COUNT(*) FROM "Transcription" t JOIN "VideoPipelineStatus" s ON s."videoId" = t."videoId" WHERE length(t.content) > 0 AND COALESCE(s.transcription->>'status', '') <> 'completed') AS "transcriberSavedNotCompleted",
            (SELECT COUNT(*) FROM "TranscriptionNeonOutbox" WHERE "syncedAt" IS NULL) AS "transcriberSyncPending",
            (SELECT COUNT(*) FROM "TranscriptionNeonOutbox" WHERE "syncedAt" IS NOT NULL) AS "transcriberSyncSynced",
            (SELECT COUNT(*) FROM "TranscriptionNeonOutbox" WHERE "lastError" IS NOT NULL) AS "transcriberSyncErrors"
        `);
        Object.assign(transcriber, Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [key, numberValue(value)])));
      } catch (error) {
        this.logger.warn(`Local transcript sync outbox unavailable: ${errorMessage(error)}`);
      }
      let chunker: Record<string, number | boolean | null> = {
        chunkerAvailable: false,
        chunkerQueue: null,
        chunkerProcessing: null,
        chunkerCompleted: null,
        chunkerFailed: null,
        chunkRowsPending: null,
        chunkRowsCompleted: null,
        chunkRowsFailed: null,
        chunkerDailyOperations: null,
        chunkerDailyBudget: Math.max(1, Number(process.env.UPSTASH_DAILY_VECTOR_BUDGET || 5000)),
      };
      try {
        const [row] = await this.localDb.$queryRawUnsafe<CountRow[]>(`
          SELECT
            COUNT(*) FILTER (WHERE (cv."videoId" IS NULL OR cv.status <> 'completed'
              OR cv."transcriptHash" <> md5(t.content || ':' || COALESCE(t."contentVersion",0)::text))) AS "chunkerQueue",
            COUNT(*) FILTER (WHERE cv.status = 'processing') AS "chunkerProcessing",
            COUNT(*) FILTER (WHERE cv.status = 'completed'
              AND cv."transcriptHash" = md5(t.content || ':' || COALESCE(t."contentVersion",0)::text)) AS "chunkerCompleted",
            COUNT(*) FILTER (WHERE cv.status = 'failed') AS "chunkerFailed",
            (SELECT COUNT(*) FROM "TranscriptChunk" WHERE status = 'pending') AS "chunkRowsPending",
            (SELECT COUNT(*) FROM "TranscriptChunk" WHERE status = 'completed') AS "chunkRowsCompleted",
            (SELECT COUNT(*) FROM "TranscriptChunk" WHERE status = 'failed') AS "chunkRowsFailed",
            COALESCE((SELECT operations FROM "TranscriptChunkerDailyUsage" WHERE "usageDate" = CURRENT_DATE),0) AS "chunkerDailyOperations"
          FROM "Transcription" t
          JOIN "Video" v ON v.id=t."videoId"
          LEFT JOIN "VideoPipelineStatus" ps ON ps."videoId"=v.id
          LEFT JOIN "TranscriptChunkerVideo" cv ON cv."videoId"=v.id
          WHERE length(t.content)>0 AND COALESCE(ps.transcription->>'status','completed')='completed'
        `);
        chunker = Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [key, numberValue(value)]));
        chunker.chunkerAvailable = true;
        chunker.chunkerDailyBudget = Math.max(1, Number(process.env.UPSTASH_DAILY_VECTOR_BUDGET || 5000));
      } catch (error) {
        this.logger.warn(`Local transcript chunker tables unavailable: ${errorMessage(error)}`);
      }
      let channels: any[] = [];
      try {
        channels = await this.localDb.$queryRawUnsafe<any[]>(`
          SELECT v."channelId" AS "channelId", COALESCE(NULLIF(BTRIM(c.name),''),NULLIF(BTRIM(v."channelName"),''),'Unknown') AS name,
            COUNT(*) AS "localVideos",
            COUNT(*) FILTER (WHERE NULLIF(BTRIM(v."audioUrl"),'') LIKE 'https://audio.com/%'
              OR EXISTS (SELECT 1 FROM "AudioTrack" at WHERE at."youtubeVideoId"=v.id AND NULLIF(BTRIM(at."audioUrl"),'') LIKE 'https://audio.com/%')) AS "audioUploaded",
            COUNT(*) FILTER (WHERE COALESCE(a.stream_ready,false)) AS "streamResolved",
            COUNT(*) FILTER (WHERE (COALESCE(a.audio_ready,false) OR NULLIF(BTRIM(v."audioUrl"),'') LIKE 'https://audio.com/%')
              AND NOT COALESCE(a.stream_ready,false)) AS "streamAwaiting",
            COUNT(*) FILTER (WHERE length(tx.content)>0) AS "transcribedLocal",
            COUNT(*) FILTER (WHERE cv.status='completed'
              AND cv."transcriptHash"=md5(tx.content || ':' || COALESCE(tx."contentVersion",0)::text)) AS "chunkedVideos",
            COALESCE(SUM(chunks.completed),0) AS "chunksIndexed",
            COALESCE(SUM(chunks.pending),0) AS "chunksPending",
            COALESCE(SUM(chunks.failed),0) AS "chunksFailed"
          FROM "Video" v
          LEFT JOIN "Channel" c ON c.id=v."channelId"
          LEFT JOIN "TranscriptChunkerVideo" cv ON cv."videoId"=v.id
          LEFT JOIN (
            SELECT "youtubeVideoId", BOOL_OR(NULLIF(BTRIM("audioUrl"),'') IS NOT NULL) AS audio_ready,
              BOOL_OR(NULLIF(BTRIM("streamUrl"),'') IS NOT NULL) AS stream_ready
            FROM "AudioTrack" WHERE "youtubeVideoId" IS NOT NULL AND "audioUrl" LIKE 'https://audio.com/%'
            GROUP BY "youtubeVideoId"
          ) a ON a."youtubeVideoId"=v.id
          LEFT JOIN "Transcription" tx ON tx."videoId"=v.id
          LEFT JOIN (SELECT "videoId", COUNT(*) FILTER (WHERE status='completed') AS completed,
              COUNT(*) FILTER (WHERE status='pending') AS pending,
              COUNT(*) FILTER (WHERE status='failed') AS failed FROM "TranscriptChunk" GROUP BY "videoId") chunks ON chunks."videoId"=v.id
          WHERE v.type::text='VIDEO' AND COALESCE(v."mediaKind"::text,'VIDEO') <> 'SHORT'
          GROUP BY v."channelId", COALESCE(NULLIF(BTRIM(c.name),''),NULLIF(BTRIM(v."channelName"),''),'Unknown') ORDER BY "localVideos" DESC
        `);
      } catch (error) {
        this.logger.warn(`Local channel pipeline breakdown unavailable: ${errorMessage(error)}`);
      }
      const data = Object.fromEntries(Object.entries(summary || {}).map(([key, value]) => [key, numberValue(value)]));
      Object.assign(data, {
        youtubeQueue, youtubeFailedExhausted, dirtyToNeon,
        ...transcriber, ...chunker, channels: jsonSafe(channels),
      });
      return { ok: true, data };
    } catch (error) {
      this.logger.warn(`Local pipeline overview unavailable: ${errorMessage(error)}`);
      return { ok: false, error: 'Local database query failed.' };
    }
  }

  private async neonOverview(): Promise<QueryResult<any>> {
    try {
      const [pipeline] = await this.neon.$queryRawUnsafe<CountRow[]>(`
        SELECT
          COUNT(DISTINCT v.id) AS videos,
          COUNT(*) FILTER (WHERE s.transcription->>'status' = 'completed') AS "transcriptionCompleted",
          COUNT(*) FILTER (WHERE COALESCE(s.transcription->>'status','pending') = 'pending') AS "transcriptionPending",
          COUNT(*) FILTER (WHERE s.transcription->>'status' = 'failed') AS "transcriptionFailed",
          COUNT(*) FILTER (WHERE s.transcription->>'status' = 'processing') AS "transcriptionProcessing",
          COUNT(*) FILTER (WHERE s.transcription->>'status' = 'language_review') AS "transcriptionLanguageReview",
          COUNT(*) FILTER (WHERE s.transcription->>'status' = 'skipped_non_english') AS "transcriptionSkipped",
          pg_database_size(current_database()) AS "databaseBytes"
        FROM "Video" v
        LEFT JOIN "VideoPipelineStatus" s ON s."videoId" = v.id
        WHERE v.type = 'VIDEO'
      `);
      const [streams] = await this.neon.$queryRawUnsafe<CountRow[]>(`
        SELECT
          COUNT(DISTINCT t."youtubeVideoId") FILTER (WHERE NULLIF(BTRIM(t."streamUrl"),'') IS NOT NULL) AS "streamResolved",
          COUNT(DISTINCT t."youtubeVideoId") FILTER (WHERE NULLIF(BTRIM(t."audioUrl"),'') IS NOT NULL AND NULLIF(BTRIM(t."streamUrl"),'') IS NULL) AS "streamAwaiting"
        FROM "AudioTrack" t
        WHERE t."youtubeVideoId" IS NOT NULL AND t."audioUrl" LIKE 'https://audio.com/%'
      `);
      const channels = await this.neon.$queryRawUnsafe<CountRow[]>(`
        SELECT v."channelId" AS "channelId", COALESCE(NULLIF(BTRIM(c.name),''),NULLIF(BTRIM(v."channelName"),''),'Unknown') AS name,
          COUNT(DISTINCT v.id) AS "neonVideos",
          COUNT(DISTINCT v.id) FILTER (WHERE COALESCE(at.audio_ready,false)) AS "neonAudioUploaded",
          COUNT(DISTINCT v.id) FILTER (WHERE COALESCE(at.stream_ready,false)) AS "neonStreamResolved",
          COUNT(DISTINCT v.id) FILTER (WHERE COALESCE(at.audio_ready,false) AND NOT COALESCE(at.stream_ready,false)) AS "neonStreamAwaiting",
          COUNT(DISTINCT v.id) FILTER (WHERE s.transcription->>'status' = 'completed') AS "neonTranscribed"
        FROM "Video" v LEFT JOIN "Channel" c ON c.id=v."channelId" LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=v.id
        LEFT JOIN (
          SELECT "youtubeVideoId",
            BOOL_OR(NULLIF(BTRIM("audioUrl"),'') IS NOT NULL) AS audio_ready,
            BOOL_OR(NULLIF(BTRIM("streamUrl"),'') IS NOT NULL) AS stream_ready
          FROM "AudioTrack" WHERE "youtubeVideoId" IS NOT NULL GROUP BY "youtubeVideoId"
        ) at ON at."youtubeVideoId"=v.id
        WHERE v.type='VIDEO' GROUP BY v."channelId", COALESCE(NULLIF(BTRIM(c.name),''),NULLIF(BTRIM(v."channelName"),''),'Unknown') ORDER BY "neonVideos" DESC
      `);
      return {
        ok: true,
        data: {
          ...Object.fromEntries(Object.entries(pipeline || {}).map(([key, value]) => [key, numberValue(value)])),
          ...Object.fromEntries(Object.entries(streams || {}).map(([key, value]) => [key, numberValue(value)])),
          channels: jsonSafe(channels),
        },
      };
    } catch (error) {
      this.logger.warn(`Neon pipeline overview unavailable: ${errorMessage(error)}`);
      return { ok: false, error: 'Neon pipeline query failed.' };
    }
  }

  private async upstashOverview(): Promise<QueryResult<any>> {
    const email = process.env.UPSTASH_EMAIL;
    const apiKey = process.env.UPSTASH_API_KEY;
    const vectorUrl = process.env.UPSTASH_RAG_VECTOR_REST_URL || process.env.UPSTASH_VECTOR_REST_URL;
    if (!email || !apiKey) return { ok: false, error: 'Upstash account read-only credentials are not configured.' };
    try {
      const auth = { username: email, password: apiKey };
      const indices = await axios.get<any[]>('https://api.upstash.com/v2/vector/index', { auth, timeout: 5000 });
      const endpoint = vectorUrl ? new URL(vectorUrl).hostname.toLowerCase() : '';
      const configuredId = process.env.UPSTASH_VECTOR_INDEX_ID;
      const index = indices.data.find((item) => {
        const indexEndpoint = String(item.endpoint || '').replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase();
        return item.id === configuredId || Boolean(endpoint && (
          endpoint === indexEndpoint || endpoint.startsWith(`${indexEndpoint}.`) || endpoint.startsWith(`${indexEndpoint}-vector.`)
        ));
      });
      if (!index) return { ok: false, error: 'Could not match the configured vector endpoint to an Upstash index.' };
      const stats = await axios.get<any>(`https://api.upstash.com/v2/vector/index/${encodeURIComponent(index.id)}/stats`, { auth, timeout: 5000 });
      const s = stats.data || {};
      const now = new Date();
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const elapsed = Math.max(1, now.getDate());
      const monthlyCostRaw = s.monthly_cost ?? s.billing;
      const monthlyCostValue = Number(monthlyCostRaw);
      const monthlyCost = monthlyCostRaw === undefined || monthlyCostRaw === null || !Number.isFinite(monthlyCostValue)
        ? null
        : monthlyCostValue;
      return {
        ok: true,
        data: {
          indexName: index.name,
          namespace: process.env.UPSTASH_RAG_NAMESPACE || 'video-chunks',
          vectorScope: 'Index total across all namespaces; namespace-specific vector count is not exposed by this stats endpoint.',
          vectorCount: numberValue(s.current_vector_count ?? s.record_count),
          storageBytes: numberValue(s.storage_usage ?? s.storage),
          monthlyUpdates: numberValue(s.monthly_update_count),
          monthlyQueries: numberValue(s.monthly_query_count),
          costs: {
            monthToDate: monthlyCost,
            projection: monthlyCost === null ? null : Math.round((monthlyCost / elapsed * daysInMonth) * 100) / 100,
            basis: 'Upstash index monthly cost extrapolated at the current calendar-day pace.',
          },
        },
      };
    } catch (error) {
      this.logger.warn(`Upstash stats unavailable: ${errorMessage(error)}`);
      return { ok: false, error: 'Upstash usage could not be fetched.' };
    }
  }

  private async fetchQueue(db: PrismaService | PrismaClient, worker: PipelineWorker, limit: number, offset: number) {
    const l = limit, o = offset;
    if (worker === 'youtube-processor') {
      const dailyPatterns = sqlPatterns('DAILY_DEVOTION_CHANNEL_PATTERNS', ['%daily devotion%', '%daily devotions%', '%daily devotional%']);
      const priorityPatterns = sqlPatterns('PRIORITY_CHANNEL_PATTERNS', [
        '%cfc india%', '%chennai%', '%rlcf%', '%river of life%', '%nccf%',
        '%thirukattupalli%', '%thanjavur%', '%thanjavaur%', '%mumbai%', '%kottayam%', '%huligi%',
      ]);
      const allPriorityPatterns = [...dailyPatterns, ...priorityPatterns];
      const priorityIds = sqlList('PRIORITY_CHANNEL_IDS');
      const focusIds = DEFAULT_TRANSCRIPTION_CHANNEL_IDS;
      const devotionWindow = isDailyDevotionWindow();
      return (db as PrismaClient).$queryRawUnsafe<any[]>(`
      SELECT v.id, v.title, COALESCE(v."channelName",c.name,'Unknown') AS "channelName", v.duration, v."publishedAt",
        v."audioUrl", at."streamUrl", COALESCE(s.ingest->>'status','pending') AS status,
        s.ingest->>'lastError' AS error, s.ingest->>'retryCount' AS retries,
        CASE WHEN $5::boolean THEN (LOWER(COALESCE(c.name,v."channelName",'')) LIKE ANY($6::text[])) ELSE false END AS "devotionPriority",
        CASE WHEN v."channelId"=ANY($7::text[]) THEN 0 ELSE 1 END AS priority
      FROM "Video" v LEFT JOIN "Channel" c ON c.id=v."channelId"
      LEFT JOIN "VideoGroup" g ON g.id=v."groupId"
      LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=v.id
      LEFT JOIN LATERAL (SELECT "streamUrl" FROM "AudioTrack" WHERE "youtubeVideoId"=v.id ORDER BY "updatedAt" DESC LIMIT 1) at ON TRUE
      LEFT JOIN (SELECT "channelId",COUNT(*) AS video_count FROM "Video" WHERE "channelId" IS NOT NULL GROUP BY "channelId") vc ON vc."channelId"=v."channelId"
      WHERE ${youtubeProcessorEligibility('$3')}
      ORDER BY CASE WHEN $5::boolean AND LOWER(COALESCE(c.name,v."channelName",'')) LIKE ANY($6::text[]) THEN 0 ELSE 1 END,
        CASE WHEN v."channelId"=ANY($7::text[]) THEN 0 ELSE 1 END,
        CASE WHEN LOWER(COALESCE(c.name,v."channelName",'')) LIKE ANY($8::text[]) OR v."channelId"=ANY($4::text[]) THEN 0 ELSE 1 END,
        CASE WHEN v."publishedAt">=NOW()-INTERVAL '7 days' THEN 0 ELSE 1 END,
        CASE c.language WHEN 'Tamil' THEN 0 WHEN 'English' THEN 1 ELSE 2 END,
        COALESCE(vc.video_count,0) DESC,v."publishedAt" ASC,v.id ASC
      LIMIT $1 OFFSET $2
      `, l, o, Number(process.env.MAX_RETRIES || 3), priorityIds, devotionWindow, dailyPatterns, focusIds, allPriorityPatterns);
    }
    if (worker === 'transcriber') return (db as PrismaClient).$queryRawUnsafe<any[]>(`
      SELECT v.id,v.title,COALESCE(v."channelName", c.name, 'Unknown') AS "channelName",v.duration,v."publishedAt",
        COALESCE(s.transcription->>'status','pending') AS status,
        s.transcription->>'lastError' AS error, s.transcription->>'retryCount' AS retries,
        v."audioUrl", c.language
      FROM "Video" v JOIN "Channel" c ON c.id=v."channelId"
      LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=v.id
      WHERE ${TRANSCRIBER_ELIGIBILITY}
      ORDER BY array_position($4::text[], v."channelId"), v."publishedAt" ASC, v.id ASC
      LIMIT $5 OFFSET $6
    `, this.transcriptionChannelIds, this.minTranscriptionDurationSeconds, this.maxRetries, this.transcriptionChannelIds, l, o);
    return (db as PrismaClient).$queryRawUnsafe<any[]>(`
      SELECT v.id,v.title,COALESCE(v."channelName",c.name,'Unknown') AS "channelName",v.duration,v."publishedAt",
        COALESCE(cv.status,'pending') AS status,cv.error,
        COALESCE(cv."chunkCount",0) AS completed,
        (SELECT COUNT(*) FROM "TranscriptChunk" ch WHERE ch."videoId"=v.id AND ch.status='pending') AS pending
      FROM "Transcription" t JOIN "Video" v ON v.id=t."videoId"
      LEFT JOIN "Channel" c ON c.id=v."channelId"
      LEFT JOIN "VideoPipelineStatus" ps ON ps."videoId"=v.id
      LEFT JOIN "TranscriptChunkerVideo" cv ON cv."videoId"=v.id
      WHERE length(t.content)>0 AND COALESCE(ps.transcription->>'status','completed')='completed'
        AND COALESCE(cv.status,'pending') IN ('pending','failed','processing','completed')
        AND (cv."videoId" IS NULL OR cv.status <> 'completed'
          OR cv."transcriptHash" <> md5(t.content || ':' || COALESCE(t."contentVersion",0)::text))
      ORDER BY COALESCE(cv."updatedAt",t."updatedAt") ASC,v.id ASC LIMIT $1 OFFSET $2
    `, l, o);
  }

  private async countQueue(db: PrismaService | PrismaClient, worker: PipelineWorker) {
    const local = worker === 'youtube-processor' || worker === 'transcriber' || worker === 'transcript-chunker';
    const table = local ? (db as PrismaClient) : this.neon;
    let query: string;
    if (worker === 'youtube-processor') query = `SELECT COUNT(*) AS count FROM "Video" v LEFT JOIN "Channel" c ON c.id=v."channelId" LEFT JOIN "VideoGroup" g ON g.id=v."groupId" LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=v.id WHERE ${youtubeProcessorEligibility(String(this.maxRetries))}`;
    else if (worker === 'transcriber') {
      const [row] = await table.$queryRawUnsafe<CountRow[]>(`SELECT COUNT(*) AS count FROM "Video" v JOIN "Channel" c ON c.id=v."channelId" LEFT JOIN "VideoPipelineStatus" s ON s."videoId"=v.id WHERE ${TRANSCRIBER_ELIGIBILITY}`, this.transcriptionChannelIds, this.minTranscriptionDurationSeconds, this.maxRetries);
      return row;
    }
    else if (worker === 'transcript-chunker') query = `SELECT COUNT(*) AS count FROM "Transcription" t JOIN "Video" v ON v.id=t."videoId" LEFT JOIN "VideoPipelineStatus" ps ON ps."videoId"=v.id LEFT JOIN "TranscriptChunkerVideo" cv ON cv."videoId"=v.id WHERE length(t.content)>0 AND COALESCE(ps.transcription->>'status','completed')='completed' AND COALESCE(cv.status,'pending') IN ('pending','failed','processing','completed') AND (cv."videoId" IS NULL OR cv.status <> 'completed' OR cv."transcriptHash" <> md5(t.content || ':' || COALESCE(t."contentVersion",0)::text))`;
    const [row] = await table.$queryRawUnsafe<CountRow[]>(query);
    return row;
  }
}

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'bigint' ? Number(value) : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function mergeChannelCounts(local: any[], neon: any[]) {
  const localByChannel = aggregateChannelRows(local, [
    'localVideos', 'audioUploaded', 'streamResolved', 'streamAwaiting', 'transcribedLocal',
    'chunkedVideos', 'chunksIndexed', 'chunksPending', 'chunksFailed',
  ]);
  const neonByChannel = aggregateChannelRows(neon, [
    'neonVideos', 'neonAudioUploaded', 'neonStreamResolved', 'neonStreamAwaiting', 'neonTranscribed',
  ]);
  const rows = new Map(localByChannel);
  for (const [key, row] of neonByChannel) {
    const existing = rows.get(key);
    rows.set(key, { ...(existing || {}), ...row, name: displayChannelName(existing?.name || row.name) });
  }
  return Array.from(rows.values()).sort((a, b) => Number(b.localVideos || 0) - Number(a.localVideos || 0));
}

function aggregateChannelRows(rows: any[], numericFields: string[]) {
  const grouped = new Map<string, Record<string, any>>();
  for (const row of rows) {
    const key = channelMergeKey(row);
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, { ...row, name: displayChannelName(row.name) });
      continue;
    }
    for (const field of numericFields) {
      const value = numberValue(row[field]);
      if (value !== null) existing[field] = (numberValue(existing[field]) || 0) + value;
    }
    if ((!existing.name || existing.name === 'Unknown') && row.name) existing.name = displayChannelName(row.name);
  }
  return grouped;
}

function channelMergeKey(row: Record<string, unknown>): string {
  if (row.channelId) return `id:${String(row.channelId).trim()}`;
  return `name:${normalizeChannelName(row.name)}`;
}

function displayChannelName(value: unknown): string {
  return String(value || 'Unknown')
    .replace(/&amp;/gi, '&')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function normalizeChannelName(value: unknown): string {
  return displayChannelName(value).trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function sqlPatterns(name: string, defaults: string[]): string[] {
  const raw = process.env[name];
  if (!raw) return defaults;
  return raw.split(',').map((value) => value.trim().toLocaleLowerCase()).filter(Boolean)
    .map((value) => value.includes('%') || value.includes('_') ? value : `%${value}%`);
}

export function youtubeProcessorEligibility(maxRetries: string): string {
  return `
    (
      (v."channelId" IS NOT NULL AND COALESCE(c."isActive",true)=true AND c.id <> 'UC_ChristianTubeOfficial')
      OR (v."channelId" IS NULL AND (v."groupId" IS NULL OR g."isActive"=true))
    )
    AND COALESCE(v."mediaKind"::text,'VIDEO') <> 'SHORT'
    AND (v.duration IS NULL OR (v.duration <> '0:00' AND v.duration NOT LIKE '0:0%'))
    AND COALESCE(s.ingest->>'status','pending') IN ('pending','failed')
    AND (
      COALESCE(s.ingest->>'status','') <> 'failed'
      OR NULLIF(s.ingest->>'lastRetryAt','')::date < CURRENT_DATE
      OR COALESCE(NULLIF(s.ingest->>'retryCount','')::int,0) < ${maxRetries}
    )
  `;
}

function sqlList(name: string): string[] {
  return (process.env[name] || '').split(',').map((value) => value.trim()).filter(Boolean);
}

function isDailyDevotionWindow(now = new Date()): boolean {
  const zone = process.env.TIMEZONE || 'Asia/Kolkata';
  const start = Math.max(0, Math.min(23, Number(process.env.DAILY_DEVOTION_PRIORITY_START_HOUR || 6))) * 60
    + Math.max(0, Math.min(59, Number(process.env.DAILY_DEVOTION_PRIORITY_START_MINUTE || 0)));
  const duration = Math.max(1, Number(process.env.DAILY_DEVOTION_PRIORITY_DURATION_MINUTES || 30));
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const current = Number(parts.find((part) => part.type === 'hour')?.value || 0) * 60
    + Number(parts.find((part) => part.type === 'minute')?.value || 0);
  return ((current - start + 1440) % 1440) < duration;
}

function jsonSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? Number(item) : item));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function source<T>(result: QueryResult<T>, fallback: string) {
  return 'error' in result
    ? { status: 'unavailable', error: result.error || fallback }
    : { status: 'connected', error: null };
}
