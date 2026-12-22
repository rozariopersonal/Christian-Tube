// Benchmark real HTTP audio sync against a disposable local PostgreSQL database.
const { createRequire } = require('node:module');
const { randomUUID, createHash } = require('node:crypto');
const { gunzipSync } = require('node:zlib');
const http = require('node:http');
const path = require('node:path');
const backend = path.resolve(__dirname, '../apps/backend');
const localRequire = createRequire(path.join(backend, 'package.json'));
const url = process.env.CT_AUDIO_BENCH_URL;
if (!url) throw new Error('CT_AUDIO_BENCH_URL is required');
const parsed = new URL(url);
if (!['localhost', '127.0.0.1'].includes(parsed.hostname) || parsed.pathname !== '/bench_audio_sync') {
  throw new Error('Use a loopback bench_audio_sync database');
}
process.env.DATABASE_URL = url;
process.env.NODE_ENV = 'test';
process.env.TS_NODE_PROJECT = path.join(backend, 'tsconfig.json');
localRequire('reflect-metadata');
localRequire('ts-node/register/transpile-only');
const { PrismaClient } = localRequire('@prisma/client');
const { Module } = localRequire('@nestjs/common');
const { NestFactory } = localRequire('@nestjs/core');
const { AudioService } = require(path.join(backend, 'src/modules/audio/audio.service'));
const { AudioController } = require(path.join(backend, 'src/modules/audio/audio.controller'));

async function main() {
  const db = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
  let queries = 0;
  db.$on('query', () => queries++);
  const prefix = 'bench-audio-' + randomUUID() + '-';
  const old = new Date('2025-01-01T00:00:00Z');
  const changed = new Date('2025-02-01T00:00:00Z');
  const since = new Date('2025-01-15T00:00:00Z').getTime();
  const service = new AudioService(db, { getLocalCacheVersion: async () => '1' });
  class BenchModule {}
  Module({ controllers: [AudioController], providers: [{ provide: AudioService, useValue: service },
    { provide: localRequire('@nestjs/config').ConfigService, useValue: {} }] })(BenchModule);
  let app;
  const canonicalHash = (body) => {
    const data = JSON.parse(body.toString()).data;
    const normalized = data.map((series) => ({
      ...series,
      tracks: series.tracks.map(({ series: _nested, ...track }) => track)
        .sort((a, b) => a.id.localeCompare(b.id)),
    })).sort((a, b) => a.id.localeCompare(b.id));
    return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  };
  const request = (base, suffix, encoding) => new Promise((resolve, reject) => {
    const start = performance.now();
    queries = 0;
    http.get(base + '/api/audio/sync' + suffix, { headers: { 'Accept-Encoding': encoding } }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const wire = Buffer.concat(chunks);
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
        const body = res.headers['content-encoding'] === 'gzip' ? gunzipSync(wire) : wire;
        const ms = +(performance.now() - start).toFixed(2);
        resolve({ ms, sql: queries, wireBytes: wire.length,
          jsonBytes: body.length, encoding: res.headers['content-encoding'] || 'identity',
          hash: createHash('sha256').update(body).digest('hex'),
          ...(suffix.includes('since=') ? { canonical: canonicalHash(body) } : {}) });
      });
      res.on('error', reject);
    }).on('error', reject);
  });
  try {
    await db.$connect();
    if (await db.audioSeries.count() || await db.audioTrack.count()) {
      throw new Error('The isolated benchmark database must have no audio data');
    }
    await db.audioSeries.createMany({ data: Array.from({ length: 254 }, (_, i) => ({
      id: prefix + i, title: 'Teaching series ' + i, description: 'A collection of Bible teachings',
      speaker: 'Speaker ' + (i % 20), category: 'Sermons', language: 'English',
      coverUrl: 'https://example.invalid/covers/' + i + '.jpg', trackCount: 74, updatedAt: old,
    })) });
    await db.$executeRawUnsafe(
      `INSERT INTO "AudioTrack" ("id","seriesId","title","speaker","durationSeconds","audioUrl","updatedAt")
       SELECT $1 || s || '-' || t, $1 || s, 'Teaching ' || t, 'Speaker ' || (s % 20),
              1800, 'https://example.invalid/audio/' || s || '/' || t, $2
       FROM generate_series(0,253) s CROSS JOIN generate_series(0,73) t`, prefix, old);
    app = await NestFactory.create(BenchModule, { logger: false, abortOnError: false });
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const results = {};
    for (const [name, suffix] of [['full', ''], ['emptyDelta', '?since=' + since]]) {
      results[name] = { identity: await request(base, suffix, 'identity'), gzip: await request(base, suffix, 'gzip') };
    }
    await db.$executeRawUnsafe(`UPDATE "AudioTrack" SET "updatedAt" = $1 WHERE "id" IN
      (SELECT "id" FROM "AudioTrack" ORDER BY "id" LIMIT 100)`, changed);
    results.delta100 = { identity: await request(base, '?since=' + since, 'identity'),
      gzip: await request(base, '?since=' + since, 'gzip') };
    results.delta100Compact = { identity: await request(base, '?since=' + since + '&compact=1', 'identity'),
      gzip: await request(base, '?since=' + since + '&compact=1', 'gzip') };
    await db.$executeRawUnsafe('UPDATE "AudioTrack" SET "updatedAt" = $1', changed);
    results.fullDelta = { identity: await request(base, '?since=' + since, 'identity'),
      gzip: await request(base, '?since=' + since, 'gzip') };
    results.fullDeltaCompact = { identity: await request(base, '?since=' + since + '&compact=1', 'identity'),
      gzip: await request(base, '?since=' + since + '&compact=1', 'gzip') };
    for (const [name, pair] of Object.entries(results)) {
      if (pair.identity.hash !== pair.gzip.hash) throw new Error('Response mismatch: ' + name);
    }
    for (const name of ['delta100', 'fullDelta']) {
      if (results[name].identity.canonical !== results[name + 'Compact'].identity.canonical) {
        throw new Error('Compact response differs: ' + name);
      }
    }
    console.log(JSON.stringify(results, null, 2));
  } finally {
    if (app) await app.close();
    await db.audioSeries.deleteMany({ where: { id: { startsWith: prefix } } });
    await db.$disconnect();
  }
}
main().catch((err) => { console.error(err); process.exitCode = 1; });
