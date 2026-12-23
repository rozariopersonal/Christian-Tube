import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProductionTranscriptBatch, progressReporter } from '../src/production_batch.js';
import { approvedV2Url } from '../src/database_identity.js';
import { saveProductionBatch } from '../src/db.js';

test('writes full batches and recovers remaining files after a failed commit', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'transcript-batch-'));
  try {
    const sizes: number[] = [];
    let fail = false;
    const write = async (items: unknown[]) => {
      if (fail) throw new Error('database unavailable');
      sizes.push(items.length);
    };
    const batch = new ProductionTranscriptBatch(directory, write);
    for (let i = 0; i < 101; i++) {
      await batch.stage({ videoId: 'video' + i, transcript: 'text', detail: {}, contentVersion: 1 });
    }
    await batch.flush();
    assert.deepEqual(sizes, [100]);
    fail = true;
    await assert.rejects(batch.flush(true));
    assert.equal((await fs.readdir(directory)).length, 1);
    fail = false;
    await new ProductionTranscriptBatch(directory, write).flush(true);
    assert.deepEqual(sizes, [100, 1]);
    assert.deepEqual(await fs.readdir(directory), []);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('limits progress writes by both elapsed time and percentage change', async () => {
  let time = 0;
  const writes: number[] = [];
  const report = progressReporter(async value => { writes.push(value); }, () => time);
  await report(20);
  time = 60_000;
  await report(15);
  await report(25);
  time = 120_000;
  await report(30);
  await report(40);
  assert.deepEqual(writes, [15, 30]);
});

test('accepts only the configured Prisma identity', () => {
  const url = 'postgresql://approved:password@pooled.db.prisma.io:5432/postgres';
  assert.equal(approvedV2Url(url, 'approved'), true);
  assert.equal(approvedV2Url(url, 'other'), false);
  assert.equal(approvedV2Url(url.replace('/postgres', '/other'), 'approved'), false);
  assert.equal(approvedV2Url('not a URL', 'approved'), false);
});

test('production writes commit together and roll back on failure', async () => {
  const queries: string[] = [];
  let released = 0;
  let fail = false;
  const client = {
    query: async (sql: string) => {
      queries.push(sql.trim());
      if (fail && sql.includes('INSERT INTO "Transcription"')) throw new Error('write failed');
      return { rows: [], rowCount: 1 };
    },
    release: () => { released++; },
  };
  const pool = { connect: async () => client } as any;
  const item = { videoId: 'one', transcript: 'text', detail: {}, contentVersion: 1,
    segments: [{ start: 0, end: 1, text: 'text' }] };
  await saveProductionBatch(pool, []);
  assert.equal(queries.length, 0);
  await saveProductionBatch(pool, [item]);
  assert.equal(queries[0], 'BEGIN');
  assert.equal(queries.at(-1), 'COMMIT');
  assert.ok(!queries.some(sql => sql.includes('VideoSentence')));
  fail = true;
  await assert.rejects(saveProductionBatch(pool, [item]), /write failed/);
  assert.equal(queries.at(-1), 'ROLLBACK');
  assert.equal(released, 2);
});
