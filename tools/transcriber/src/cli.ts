#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { Command } from 'commander';
import { TranscriberConfig, VideoRow } from './types.js';
import {
  batchMarkSkipped,
  batchSaveSentences,
  batchMarkCompleted,
  countPendingNeonTranscripts,
  createDbPool,
  ensureSchema,
  fetchEligibleVideos,
  fetchNeonTranscriptBatch,
  fetchOneVideo,
  markFailed,
  markNeonTranscriptBatchSynced,
  markProcessing,
  recordNeonTranscriptBatchFailure,
  releaseStaleProcessing,
  saveCompletedLocally,
  updateProgress,
  verifyLocalSchema,
} from './db.js';
import { AsrClient } from './asr_client.js';
import { processVideo, LanguageDecisionError } from './transcriber.js';
import { checkTitleLanguageHint } from './language_filter.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CHANNEL_IDS = [
  'UCpZG4Vl2tqg5cIfGMocI2Ag', // CFC India - Zac Poonen
  'UCL8wQnv6qB7rZtEYfY3vPtw', // River of Life Christian Fellowship (RLCF)
  'UCPPkrC9R5ED2R2JRTaQgETw', // NCCF Church
];
const NEON_BATCH_SIZE = 100;

function loadConfig(): TranscriberConfig {
  const localUrl = (
    process.env.TRANSCRIBER_LOCAL_DATABASE_URL || process.env.LOCAL_DATABASE_URL || process.env.DATABASE_URL || ''
  ).trim();
  const neonUrl = (
    process.env.TRANSCRIPT_NEON_DATABASE_URL || process.env.NEON_DATABASE_URL || process.env.DATABASE_URL || ''
  ).trim();
  const channelIds = (
    process.env.TRANSCRIPTION_CHANNEL_IDS || DEFAULT_CHANNEL_IDS.join(',')
  ).split(',').map((id) => id.trim()).filter(Boolean);

  return {
    dbUrl: localUrl,
    neonDbUrl: neonUrl,
    neonSyncEnabled: process.env.TRANSCRIPT_NEON_SYNC_ENABLED === 'true',
    contentVersion: parseInt(process.env.CONTENT_VERSION || '3', 10),
    pollIntervalSec: Math.max(5, parseInt(process.env.POLL_INTERVAL || '60', 10)),
    batchLimit: Math.max(1, parseInt(process.env.BATCH_LIMIT || '5', 10)),
    maxRetries: Math.max(1, parseInt(process.env.MAX_RETRIES || '3', 10)),
    workDir: process.env.WORK_DIR || path.join(__dirname, '../.work'),
    audioComToken: process.env.AUDIO_COM_TOKEN || '',
    channelIds,
    minimumDurationSeconds: Math.max(1800, parseInt(process.env.MIN_TRANSCRIPTION_DURATION_SECONDS || '1800', 10)),
    neonBatchSize: NEON_BATCH_SIZE,
    pythonBin: process.env.PYTHON_BIN || 'python',
    logSentences: process.env.LOG_SENTENCES !== 'false',
  };
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sleepInterruptibly(seconds: number, shouldStop: () => boolean): Promise<void> {
  return new Promise(async (resolve) => {
    for (let remaining = seconds; remaining > 0 && !shouldStop(); remaining--) {
      await pause(1000);
    }
    resolve();
  });
}

async function runOneVideo(
  video: VideoRow,
  cfg: TranscriberConfig,
  localPool: ReturnType<typeof createDbPool>,
  neonPool: ReturnType<typeof createDbPool> | null,
  asr: AsrClient
): Promise<void> {
  const titleHint = checkTitleLanguageHint(video.title);
  if (titleHint) {
    await batchMarkSkipped(localPool, [{
      videoId: video.id,
      reason: titleHint.reason,
      channelLanguage: video.channelLanguage,
      status: 'skipped_non_english',
      contentVersion: cfg.contentVersion,
    }]);
    console.log(`[Transcriber] Skipped ${video.id}: ${titleHint.reason}`);
    return;
  }

  await markProcessing(localPool, video.id);
  try {
    console.log(`[Transcriber] Checking language and transcribing ${video.id}: ${(video.title || '').slice(0, 70)}`);
    const result = await processVideo(video, cfg, asr, (pct) => updateProgress(localPool, video.id, pct));
    const item = {
      videoId: video.id,
      transcript: result.transcript,
      detail: {
        source: result.source,
        maxSec: result.maxSec,
        contentVersion: cfg.contentVersion,
        wordCount: result.wordCount,
        segmentCount: result.segments.length,
        languageSamples: result.languageSamples,
        report: result.report || {},
      },
      contentVersion: cfg.contentVersion,
      segments: result.segments,
    };

    await saveCompletedLocally(localPool, item, process.env.TRANSCRIBER_DATABASE_MODE === 'production-v2');
    console.log(`[Transcriber] Saved ${video.id} to the configured database.`);
    if (cfg.neonSyncEnabled && neonPool) {
      await syncFullNeonBatches(localPool, neonPool, cfg.neonBatchSize);
    }
  } catch (err: any) {
    if (err instanceof LanguageDecisionError) {
      await batchMarkSkipped(localPool, [{
        videoId: video.id,
        reason: err.decision.reason,
        channelLanguage: video.channelLanguage,
        status: err.decision.status === 'language_review' ? 'language_review' : 'skipped_non_english',
        languageSamples: err.languageSamples,
        contentVersion: cfg.contentVersion,
      }]);
      console.log(`[Transcriber] ${err.decision.status} ${video.id}: ${err.decision.reason}`);
      return;
    }
    console.error(`[Transcriber] Failed ${video.id}: ${err.message}`);
    await markFailed(localPool, video.id, err.message);
  }
}

/** Neon receives only full 100-transcript batches; pending items survive restarts. */
export async function syncFullNeonBatches(
  localPool: ReturnType<typeof createDbPool>,
  neonPool: ReturnType<typeof createDbPool>,
  batchSize = NEON_BATCH_SIZE
): Promise<number> {
  let synced = 0;
  while (await countPendingNeonTranscripts(localPool) >= batchSize) {
    const items = await fetchNeonTranscriptBatch(localPool, batchSize);
    if (items.length < batchSize) break;
    const videoIds = items.map((item) => item.videoId);
    const client = await neonPool.connect();
    try {
      await client.query('BEGIN');
      await batchSaveSentences(client, items);
      await batchMarkCompleted(client, items);
      await client.query('COMMIT');
      await markNeonTranscriptBatchSynced(localPool, videoIds);
      synced += items.length;
      console.log(`[Transcriber] Synced ${items.length} transcripts to Neon.`);
    } catch (err: any) {
      await client.query('ROLLBACK');
      await recordNeonTranscriptBatchFailure(localPool, videoIds, err.message);
      console.error(`[Transcriber] Neon transcript batch retained for retry: ${err.message}`);
      break;
    } finally {
      client.release();
    }
  }
  return synced;
}

async function main() {
  const program = new Command();
  program
    .name('transcriber')
    .description('Transcribes English videos from the configured channel allowlist')
    .option('--video <id>', 'Process one video only if it satisfies the strict queue rules')
    .option('--once', 'Process one queue batch and exit')
    .option('--batch <limit>', 'Maximum videos to process this poll', (value) => parseInt(value, 10))
    .parse(process.argv);

  const options = program.opts();
  const cfg = loadConfig();
  if (process.env.TRANSCRIBER_DATABASE_MODE === 'production-v2') {
    const host = new URL(cfg.dbUrl).hostname;
    if (!/^ep-misty-queen-boz3phuo(?:-pooler)?\./.test(host) || cfg.neonSyncEnabled) {
      throw new Error('Production V2 transcription requires its approved database with Neon sync disabled.');
    }
  }
  if (options.batch) cfg.batchLimit = Math.max(1, options.batch);
  if (!cfg.dbUrl) throw new Error('LOCAL_DATABASE_URL is required');
  const approvedChannels = [...DEFAULT_CHANNEL_IDS].sort();
  if (JSON.stringify([...cfg.channelIds].sort()) !== JSON.stringify(approvedChannels)) {
    throw new Error('Transcription channel allowlist must be exactly CFC India, RLCF, and NCCF.');
  }
  if (cfg.neonSyncEnabled && !cfg.neonDbUrl) {
    throw new Error('DATABASE_URL (Neon) is required when transcript Neon sync is enabled');
  }
  if (cfg.neonSyncEnabled && cfg.dbUrl === cfg.neonDbUrl) {
    throw new Error('Local transcription storage and Neon transcript destination must use different databases.');
  }

  const localPool = createDbPool(cfg.dbUrl);
  const neonPool = cfg.neonSyncEnabled ? createDbPool(cfg.neonDbUrl) : null;
  await ensureSchema(localPool);
  await verifyLocalSchema(localPool);
  await releaseStaleProcessing(localPool);
  const asr = new AsrClient(cfg.pythonBin, path.join(__dirname, 'asr_runner.py'));
  let stopping = false;
  const stop = () => { stopping = true; };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);

  try {
    if (neonPool) await syncFullNeonBatches(localPool, neonPool, cfg.neonBatchSize);
    if (options.video) {
      const video = await fetchOneVideo(localPool, options.video, cfg);
      if (!video) throw new Error(`Video ${options.video} is not eligible (must be one of the three channels, ≥30 minutes, audio-ingested, and pending).`);
      await runOneVideo(video, cfg, localPool, neonPool, asr);
      return;
    }

    do {
      const rows = await fetchEligibleVideos(localPool, cfg);
      if (rows.length === 0) {
        if (options.once) break;
        if (neonPool) await syncFullNeonBatches(localPool, neonPool, cfg.neonBatchSize);
        console.log(`[Transcriber] No eligible videos. Polling again in ${cfg.pollIntervalSec}s.`);
        await sleepInterruptibly(cfg.pollIntervalSec, () => stopping);
        continue;
      }
      console.log(`[Transcriber] Found ${rows.length} eligible video(s).`);
      for (const video of rows) {
        if (stopping) break;
        await runOneVideo(video, cfg, localPool, neonPool, asr);
      }
      if (neonPool) await syncFullNeonBatches(localPool, neonPool, cfg.neonBatchSize);
      if (options.once) break;
    } while (!stopping);
  } finally {
    asr.close();
    await Promise.all([localPool.end(), neonPool?.end()]);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[Transcriber Fatal Error]', err.message);
    process.exitCode = 1;
  });
}
