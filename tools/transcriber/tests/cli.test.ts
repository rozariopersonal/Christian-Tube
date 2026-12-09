import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { syncFullNeonBatches } from '../src/cli.js';

function outboxHarness(pendingCount: number) {
  const localCalls: { sql: string; params?: any[] }[] = [];
  const neonCalls: { sql: string; params?: any[] }[] = [];
  let pending = pendingCount;
  const localPool: any = {
    async query(sql: string, params?: any[]) {
      localCalls.push({ sql, params });
      if (sql.includes('SELECT count(*)')) return { rows: [{ count: pending }] };
      if (sql.includes('SELECT t."videoId"')) {
        return {
          rows: Array.from({ length: Math.min(pending, 100) }, (_, index) => ({
            videoId: `video-${index}`,
            content: `transcript-${index}`,
            source: 'parakeet',
            contentVersion: 3,
            wordCount: 1,
            segmentCount: 1,
            maxSec: 60,
            detail: { languageSamples: [] },
          })),
        };
      }
      if (sql.includes('SELECT "videoId", "seq"')) {
        return {
          rows: Array.from({ length: Math.min(pending, 100) }, (_, index) => ({
            videoId: `video-${index}`, seq: 0, text: 'hello', startSec: 0, endSec: 1,
          })),
        };
      }
      if (sql.includes('UPDATE "TranscriptionNeonOutbox"') && sql.includes('SET "syncedAt"=CURRENT_TIMESTAMP')) {
        pending = Math.max(0, pending - (params?.[0]?.length || 0));
      }
      return { rows: [], rowCount: 1 };
    },
  };
  const neonPool: any = {
    async connect() {
      return {
        async query(sql: string, params?: any[]) {
          neonCalls.push({ sql, params });
          return { rows: [], rowCount: 1 };
        },
        release() {},
      };
    },
  };
  return { localPool, neonPool, localCalls, neonCalls };
}

describe('100-video Neon transcript batches', () => {
  it('keeps fewer than 100 completed local transcripts in the outbox', async () => {
    const h = outboxHarness(99);
    const synced = await syncFullNeonBatches(h.localPool, h.neonPool);
    assert.equal(synced, 0);
    assert.equal(h.neonCalls.length, 0);
    assert.equal(h.localCalls.filter((call) => call.sql.includes('UPDATE "TranscriptionNeonOutbox"')).length, 0);
  });

  it('commits exactly 100 transcripts to Neon and marks those outbox rows synced', async () => {
    const h = outboxHarness(100);
    const synced = await syncFullNeonBatches(h.localPool, h.neonPool);
    assert.equal(synced, 100);
    assert.equal(h.neonCalls[0].sql, 'BEGIN');
    assert.match(h.neonCalls[1].sql, /INSERT INTO "VideoSentence"/);
    assert.match(h.neonCalls[2].sql, /INSERT INTO "Transcription"/);
    assert.match(h.neonCalls[3].sql, /INSERT INTO "VideoPipelineStatus"/);
    assert.equal(h.neonCalls.at(-1)?.sql, 'COMMIT');
    const syncedOutboxCall = h.localCalls.find((call) => call.sql.includes('UPDATE "TranscriptionNeonOutbox"'));
    assert.equal(syncedOutboxCall?.params?.[0].length, 100);
  });

  it('keeps a failed Neon batch pending so the next poll can retry it', async () => {
    const h = outboxHarness(100);
    let failOnce = true;
    h.neonPool.connect = async () => ({
      async query(sql: string, params?: any[]) {
        h.neonCalls.push({ sql, params });
        if (failOnce && sql.includes('INSERT INTO "VideoSentence"')) {
          failOnce = false;
          throw new Error('temporary Neon outage');
        }
        return { rows: [], rowCount: 1 };
      },
      release() {},
    });

    assert.equal(await syncFullNeonBatches(h.localPool, h.neonPool), 0);
    assert.ok(h.localCalls.some((call) => call.sql.includes('attemptCount"="attemptCount"+1')));
    assert.equal(h.localCalls.some((call) => call.sql.includes('UPDATE "TranscriptionNeonOutbox"') && call.sql.includes('syncedAt"=CURRENT_TIMESTAMP')), false);
    assert.equal(await syncFullNeonBatches(h.localPool, h.neonPool), 100);
  });
});
