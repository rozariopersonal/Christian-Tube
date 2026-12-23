import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  transcriptionRowFromItem,
  batchMarkCompleted,
  batchMarkSkipped,
  hasTranscription,
  fetchEligibleVideos,
  fetchNeonTranscriptBatch,
  saveCompletedLocally,
} from '../src/db.js';
import type { BatchCompletedItem, BatchSkippedItem } from '../src/db.js';

function mockPool() {
  const calls: any[] = [];
  return {
    calls,
    async query(sql: string, params?: any[]) {
      calls.push({ sql, params });
      return { rowCount: 1, rows: [] };
    },
  };
}

describe('transcriptionRowFromItem', () => {
  it('maps a completed item to a Transcription row', () => {
    const item: BatchCompletedItem = {
      videoId: 'vid1',
      transcript: '[00:01 00:02] Hello world.',
      detail: { source: 'parakeet', wordCount: 2, segmentCount: 1, maxSec: 2.5 },
      contentVersion: 3,
      segments: [],
    };
    assert.deepEqual(transcriptionRowFromItem(item), {
      videoId: 'vid1',
      transcript: '[00:01 00:02] Hello world.',
      source: 'parakeet',
      contentVersion: 3,
      wordCount: 2,
      segmentCount: 1,
      maxSec: 2.5,
    });
  });

  it('defaults missing fields and source', () => {
    const item: BatchCompletedItem = {
      videoId: 'vid2',
      transcript: 'x',
      detail: {},
      contentVersion: 1,
    };
    assert.deepEqual(transcriptionRowFromItem(item), {
      videoId: 'vid2',
      transcript: 'x',
      source: 'parakeet',
      contentVersion: 1,
      wordCount: null,
      segmentCount: null,
      maxSec: null,
    });
  });
});

describe('batchMarkCompleted', () => {
  it('writes transcription rows and upserts per-video pipeline status', async () => {
    const pool: any = mockPool();
    const items: BatchCompletedItem[] = [
      {
        videoId: 'vid1',
        transcript: 't1',
        detail: { source: 'parakeet' },
        contentVersion: 3,
      },
      {
        videoId: 'vid2',
        transcript: 't2',
        detail: { source: 'parakeet' },
        contentVersion: 3,
      },
    ];

    const n = await batchMarkCompleted(pool, items);
    assert.equal(n, 2);
    assert.equal(pool.calls.length, 2);

    // First call: multi-row Transcription upsert (writes content into the new table)
    const insert = pool.calls[0];
    assert.match(insert.sql, /INSERT INTO "Transcription"/);
    assert.match(insert.sql, /ON CONFLICT \("videoId"\)/);
    assert.deepEqual(insert.params, [
      'vid1', 't1', 'parakeet', 3, null, null, null,
      'vid2', 't2', 'parakeet', 3, null, null, null,
    ]);

    // Second call: VideoPipelineStatus upsert covering transcription + chunk + contentVersion
    const status = pool.calls[1];
    assert.match(status.sql, /INSERT INTO "VideoPipelineStatus"/);
    assert.match(status.sql, /ON CONFLICT \("videoId"\)/);
    assert.match(status.sql, /"contentVersion" = EXCLUDED."contentVersion"/);
    assert.match(status.sql, /"transcription" = COALESCE/);
    assert.ok(status.sql.includes('$4::jsonb, CURRENT_TIMESTAMP'), 'status INSERT must provide every target column');
    assert.deepEqual(status.params.slice(0), [
      'vid1', 3,
      JSON.stringify({ status: 'completed', progress: 100, retryCount: 0, detail: { source: 'parakeet' }, lastError: null }),
      JSON.stringify({ status: 'pending', error: null, retryCount: 0 }),
      'vid2', 3,
      JSON.stringify({ status: 'completed', progress: 100, retryCount: 0, detail: { source: 'parakeet' }, lastError: null }),
      JSON.stringify({ status: 'pending', error: null, retryCount: 0 }),
    ]);
  });
});

describe('batchMarkSkipped', () => {
  it('stores a durable non-English skip state without writing empty content', async () => {
    const pool: any = mockPool();
    const items: BatchSkippedItem[] = [
      { videoId: 'vid9', reason: 'non-english', channelLanguage: 'Tamil', contentVersion: 3 },
    ];

    const n = await batchMarkSkipped(pool, items);
    assert.equal(n, 1);
    assert.equal(pool.calls.length, 1);
    const status = pool.calls[0];
    assert.match(status.sql, /INSERT INTO "VideoPipelineStatus"/);
    assert.ok(status.sql.includes('$4::jsonb, CURRENT_TIMESTAMP'), 'skipped status INSERT must provide every target column');
    assert.ok(!/"content"\s*=/.test(status.sql), 'skipped update must not write content column');
    assert.equal(status.params[1], 3);
    assert.deepEqual(JSON.parse(status.params[2]), {
      status: 'skipped_non_english',
      progress: 100,
      retryCount: 0,
      detail: {
        skipped: true,
        reason: 'non-english',
        channelLanguage: 'Tamil',
      },
      lastError: null,
    });
  });
});

describe('fetchEligibleVideos', () => {
  it('limits transcription to approved, ingested audio videos at least 30 minutes long', async () => {
    const pool: any = mockPool();
    const cfg: any = {
      channelIds: ['cfc', 'rlcf', 'nccf'],
      minimumDurationSeconds: 1800,
      maxRetries: 3,
      batchLimit: 5,
    };
    await fetchEligibleVideos(pool, cfg);
    const { sql, params } = pool.calls[0];
    assert.match(sql, /v\."channelId" = ANY\(\$1::text\[\]\)/);
    assert.match(sql, /END >= \$2/);
    assert.match(sql, /s\.ingest->>'status', 'pending'\) = 'completed'/);
    assert.match(sql, /v\."audioUrl" IS NOT NULL/);
    assert.ok(sql.includes('v.id NOT IN (SELECT t."videoId" FROM "Transcription"'));
    assert.match(sql, /v\.type = 'VIDEO'::"VideoType"/);
    assert.match(sql, /COALESCE\(v\."mediaKind"::text, 'VIDEO'\) <> 'SONG'/);
    assert.ok(sql.includes("t.content <> ''"));
    assert.ok(!sql.includes('length(t.content)'));
    assert.deepEqual(params, [['cfc', 'rlcf', 'nccf'], 1800, 3, ['cfc', 'rlcf', 'nccf'], 5]);
  });
});

describe('transcript outbox persistence', () => {
  it('writes directly to V2 without scheduling a legacy Neon transfer', async () => {
    const calls: any[] = [];
    const client: any = {
      async query(sql: string, params?: any[]) {
        calls.push({ sql, params });
        return { rowCount: 1, rows: [] };
      },
      release() { calls.push({ sql: 'RELEASE' }); },
    };
    const pool: any = { async connect() { return client; } };
    await saveCompletedLocally(pool, {
      videoId: 'vid1', transcript: 'hello', detail: { source: 'parakeet' },
      contentVersion: 3, segments: [{ start: 0, end: 1, text: 'hello' }],
    }, true);
    assert.ok(calls.some((call) => call.sql.includes('INSERT INTO "Transcription"')));
    assert.ok(!calls.some((call) => call.sql.includes('VideoSentence')));
    assert.ok(!calls.some((call) => /TranscriptionNeonOutbox|local_dirty_videos/.test(call.sql)));
    assert.equal(calls.at(-2).sql, 'COMMIT');
    assert.equal(calls.at(-1).sql, 'RELEASE');
  });

  it('commits local transcript data and its outbox row in one transaction', async () => {
    const calls: any[] = [];
    const client: any = {
      async query(sql: string, params?: any[]) {
        calls.push({ sql, params });
        return { rowCount: 1, rows: [] };
      },
      release() { calls.push({ sql: 'RELEASE' }); },
    };
    const pool: any = { async connect() { return client; } };
    await saveCompletedLocally(pool, {
      videoId: 'vid1', transcript: 'hello', detail: { source: 'parakeet' },
      contentVersion: 3, segments: [{ start: 0, end: 1, text: 'hello' }],
    });
    assert.equal(calls[0].sql, 'BEGIN');
    assert.ok(calls.some((call) => call.sql.includes('INSERT INTO "TranscriptionNeonOutbox"')));
    assert.ok(calls.some((call) => call.sql.includes('INSERT INTO "local_dirty_videos"')));
    assert.equal(calls.at(-2).sql, 'COMMIT');
    assert.equal(calls.at(-1).sql, 'RELEASE');
  });

  it('clamps a Neon transcript transfer to at most 100 videos', async () => {
    const pool: any = mockPool();
    await fetchNeonTranscriptBatch(pool, 500);
    assert.deepEqual(pool.calls[0].params, [100]);
  });
});

describe('hasTranscription', () => {
  it('reads an existing transcript from the Transcription table', async () => {
    const calls: any[] = [];
    const pool: any = {
      async query(sql: string, params?: any[]) {
        calls.push({ sql, params });
        return { rows: [{ content: 'existing transcript', source: 'parakeet' }] };
      },
    };
    const result = await hasTranscription(pool, 'vid1', 3);
    assert.deepEqual(result, { transcript: 'existing transcript', source: 'parakeet' });
    assert.match(calls[0].sql, /FROM "Transcription"/);
    assert.ok(calls[0].sql.includes(`"content" <> ''`));
    assert.deepEqual(calls[0].params, ['vid1', 3]);
  });

  it('returns null when no transcription exists', async () => {
    const pool: any = { async query() { return { rows: [] }; } };
    assert.deepEqual(await hasTranscription(pool, 'vid1', 3), { transcript: null, source: null });
  });
});
