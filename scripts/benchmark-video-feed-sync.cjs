// Isolated local PostgreSQL/Redis benchmark. Never use production URLs.
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const backend = path.resolve(__dirname, '../apps/backend');
const localRequire = createRequire(path.join(backend, 'package.json'));
const databaseUrl = process.env.CT_FEED_BENCH_URL;
const redisUrl = process.env.CT_FEED_BENCH_REDIS_URL;
if (!databaseUrl || !redisUrl) throw new Error('Both benchmark URLs are required');
const dbUrl = new URL(databaseUrl);
const cacheUrl = new URL(redisUrl);
const loopback = (url) => ['127.0.0.1', 'localhost'].includes(url.hostname);
if (!loopback(dbUrl) || dbUrl.pathname !== '/bench_video_feed' ||
    !loopback(cacheUrl) || cacheUrl.protocol !== 'redis:') {
  throw new Error('Use a loopback bench_video_feed database and loopback Redis');
}
process.env.DATABASE_URL = databaseUrl;
process.env.NODE_ENV = 'test';
process.env.TS_NODE_PROJECT = path.join(backend, 'tsconfig.json');
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
localRequire('reflect-metadata');
localRequire('ts-node/register/transpile-only');
const { PrismaClient } = localRequire('@prisma/client');
const { Module, Controller, Get } = localRequire('@nestjs/common');
const { NestFactory } = localRequire('@nestjs/core');
const Redis = localRequire('ioredis');
const { CacheService } = require(path.join(backend, 'src/modules/cache/cache.service'));
const { VideosService } = require(path.join(backend, 'src/modules/videos/videos.service'));
const { VideosController } = require(path.join(backend, 'src/modules/videos/videos.controller'));
const { SyncService } = require(path.join(backend, 'src/modules/sync/sync.service'));

async function main() {
  const run = randomUUID();
  const channels = Array.from({ length: 12 }, (_, i) => ({
    id: 'bench-' + run + '-' + i, name: 'Benchmark channel ' + i,
    category: 'General', isActive: true,
  }));
  const db = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
  const redis = new Redis(redisUrl);
  let queries = [];
  let edited = false;
  let added = false;
  db.$on('query', (event) => queries.push(event.query));
  const config = { get: (key) => ({
    'redis.url': redisUrl, 'redis.cachePrefix': 'ct:bench:feed:' + run,
    'youtube.syncEnabled': true,
  })[key] };
  const cache = new CacheService(config);
  if (cache.getStatus().provider !== 'ioredis') throw new Error('Unexpected cache provider');
  const youtube = {
    hasApiKey: () => true, fetchChannelMetadata: async () => null,
    fetchPlaylistItems: async (id) => ({
      items: Array.from({ length: added && id === channels[0].id ? 9 : 8 },
        (_, i) => ({ contentDetails: { videoId: id + '-v' + i } })),
    }),
    verifyVideosVisibility: async (ids) => new Map(ids.map((id) => [id, {
      status: 'eligible', item: {
        snippet: { title: 'Sermon ' + id, description: 'A teaching', channelTitle: 'Benchmark',
          publishedAt: id === channels[0].id + '-v8' ? '2026-01-01T00:00:00.000Z' : '2025-01-01T00:00:00.000Z' },
        contentDetails: { duration: 'PT10M', caption: 'false' },
        statistics: { viewCount: edited && [channels[0].id + '-v0', channels[1].id + '-v0'].includes(id) ? '43' : '42' },
      },
    }])),
    parseIsoDuration: () => '10:00', parseIsoDurationSeconds: () => 600,
  };
  const sync = new SyncService(config, db, youtube, cache);
  sync.sleep = async () => {};
  const videos = new VideosService(db, config, {}, cache);
  const controller = new VideosController(videos);
  // Mount the real feed handler without loading unrelated authentication guards.
  class BenchController {
    feed() { return controller.getVideos(undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, 20); }
  }
  Controller('api/videos')(BenchController);
  Get()(BenchController.prototype, 'feed', Object.getOwnPropertyDescriptor(BenchController.prototype, 'feed'));
  class BenchModule {}
  Module({ controllers: [BenchController] })(BenchModule);
  let app;
  const commandCounts = async () => {
    const info = await redis.info('commandstats');
    return Object.fromEntries([...info.matchAll(/^cmdstat_(get|set|incr):calls=(\d+)/gm)]
      .map((m) => [m[1], Number(m[2])]));
  };
  const delta = (after, before) => Object.fromEntries(['get', 'set', 'incr']
    .map((key) => [key, (after[key] || 0) - (before[key] || 0)]));
  const request = async () => {
    queries = [];
    const start = performance.now();
    const response = await fetch((await app.getUrl()) + '/api/videos?limit=20');
    const body = await response.text();
    await new Promise(setImmediate);
    if (!response.ok) throw new Error('Feed HTTP ' + response.status);
    const rows = JSON.parse(body);
    return { ms: +(performance.now() - start).toFixed(2), bytes: Buffer.byteLength(body),
      sql: queries.length, rows: rows.length, containsNew: rows.some((r) => r.id === channels[0].id + '-v8') };
  };
  const measureSync = async () => {
    const before = await commandCounts();
    queries = [];
    const start = performance.now();
    await sync.syncAllChannels(true);
    await new Promise(setImmediate);
    const ms = +(performance.now() - start).toFixed(2);
    const sql = [...queries];
    const redis = delta(await commandCounts(), before);
    const feed = await request();
    return { ms, sql: sql.length,
      videoWrites: sql.filter((q) => /(?:INSERT INTO|UPDATE) "public"\."Video"/i.test(q)).length,
      redis, feed };
  };
  try {
    await db.$connect();
    await cache.redisClient.connect();
    if (await db.channel.count() || await db.video.count()) {
      throw new Error('The isolated benchmark database must have no channels or videos');
    }
    await db.channel.createMany({ data: channels });
    await sync.syncAllChannels(true, true);
    app = await NestFactory.create(BenchModule, { logger: false, abortOnError: false });
    await app.listen(0, '127.0.0.1');
    const cold = await request();
    const warm = await request();
    const unchanged = await measureSync();
    edited = true;
    const twoEdits = await measureSync();
    added = true;
    const newUpload = await measureSync();
    if (!newUpload.feed.containsNew) throw new Error('New upload was not visible in the feed');
    console.log(JSON.stringify({ channels: 12, videos: 96, cold, warm, unchanged, twoEdits, newUpload }, null, 2));
  } finally {
    if (app) await app.close();
    const ids = channels.map((c) => c.id);
    await db.video.deleteMany({ where: { channelId: { in: ids } } });
    await db.channel.deleteMany({ where: { id: { in: ids } } });
    const keys = await redis.keys('ct:bench:feed:' + run + ':*');
    if (keys.length) await redis.del(...keys);
    await cache.onModuleDestroy();
    await redis.quit();
    await db.$disconnect();
  }
}
main().catch((err) => { console.error(err); process.exitCode = 1; });
