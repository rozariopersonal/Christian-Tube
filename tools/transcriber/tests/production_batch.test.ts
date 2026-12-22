import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProductionTranscriptBatch, progressReporter } from '../src/production_batch.js';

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
