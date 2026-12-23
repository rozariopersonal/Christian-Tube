import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import {
  checkExports, classifyExports, discoverExports, ensureExportQueue, exportFullBatches,
} from '../src/prisma_export.js';

test('exports full batches without changing conflicting production transcripts', {
  skip: !process.env.TEST_PIPELINE_DATABASE_URL,
}, async () => {
  const url = process.env.TEST_PIPELINE_DATABASE_URL!;
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
  const suffix = randomUUID().replaceAll('-', '');
  const localSchema = 'local_' + suffix;
  const targetSchema = 'target_' + suffix;
  const admin = new pg.Pool({ connectionString: url });
  const local = new pg.Pool({ connectionString: url, options: '-c search_path=' + localSchema });
  const target = new pg.Pool({ connectionString: url, options: '-c search_path=' + targetSchema });
  const tables = `
    CREATE TABLE "Video" (id text PRIMARY KEY, "channelId" text);
    CREATE TABLE "Transcription" ("videoId" text PRIMARY KEY REFERENCES "Video"(id),
      content text NOT NULL, source text NOT NULL DEFAULT 'parakeet', "contentVersion" int NOT NULL DEFAULT 3,
      "wordCount" int, "segmentCount" int, "maxSec" float8, "createdAt" timestamp DEFAULT now(),
      "updatedAt" timestamp DEFAULT now());
    CREATE TABLE "VideoPipelineStatus" ("videoId" text PRIMARY KEY REFERENCES "Video"(id),
      "contentVersion" int DEFAULT 0, transcription jsonb, chunk jsonb, "updatedAt" timestamp);
  `;
  try {
    await admin.query(`CREATE SCHEMA ${localSchema}; CREATE SCHEMA ${targetSchema}`);
    await local.query(tables);
    await target.query(tables);
    await local.query(`INSERT INTO "Video" SELECT 'v'||lpad(i::text,3,'0'),
      'UCpZG4Vl2tqg5cIfGMocI2Ag' FROM generate_series(1,103) i WHERE i <> 100;
      INSERT INTO "Transcription" ("videoId",content) SELECT id,'local '||id FROM "Video"`);
    await target.query(`INSERT INTO "Video" SELECT 'v'||lpad(i::text,3,'0'),
      'UCpZG4Vl2tqg5cIfGMocI2Ag' FROM generate_series(1,102) i WHERE i <> 100;
      INSERT INTO "Transcription" ("videoId",content) VALUES ('v101','local v101'),('v102','production')`);
    assert.deepEqual(await checkExports(local, target), { ready: 99, synced: 1, conflict: 1, missing_video: 1 });
    await ensureExportQueue(local);
    await discoverExports(local);
    await classifyExports(local, target);
    assert.equal(await exportFullBatches(local, target), 0);
    await local.query(`INSERT INTO "Video" VALUES ('v100','UCpZG4Vl2tqg5cIfGMocI2Ag');
      INSERT INTO "Transcription" ("videoId",content) VALUES ('v100','local v100')`);
    await target.query(`INSERT INTO "Video" VALUES ('v100','UCpZG4Vl2tqg5cIfGMocI2Ag');
      ALTER TABLE "VideoPipelineStatus" ADD CONSTRAINT fail_test CHECK ("videoId" <> 'v001')`);
    await discoverExports(local);
    await classifyExports(local, target);
    await assert.rejects(exportFullBatches(local, target));
    assert.equal((await target.query('SELECT count(*)::int AS n FROM "Transcription"')).rows[0].n, 2);
    await target.query('ALTER TABLE "VideoPipelineStatus" DROP CONSTRAINT fail_test');
    assert.equal(await exportFullBatches(local, target), 100);
    assert.equal(await exportFullBatches(local, target), 0);
    assert.equal((await target.query(`SELECT content FROM "Transcription" WHERE "videoId"='v102'`)).rows[0].content, 'production');
    assert.equal((await local.query(`SELECT state FROM "PrismaTranscriptExport" WHERE "videoId"='v102'`)).rows[0].state, 'conflict');
    assert.equal((await local.query(`SELECT state FROM "PrismaTranscriptExport" WHERE "videoId"='v103'`)).rows[0].state, 'missing_video');
  } finally {
    await Promise.all([local.end(), target.end()]);
    await admin.query(`DROP SCHEMA IF EXISTS ${localSchema} CASCADE; DROP SCHEMA IF EXISTS ${targetSchema} CASCADE`);
    await admin.end();
  }
});
