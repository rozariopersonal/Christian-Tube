// Exercise the real search controller against an isolated local PostgreSQL and Redis.
// Both URLs are required. Never point this benchmark at production.
const { createRequire } = require('node:module');
const { randomUUID, createHash } = require('node:crypto');
const path = require('node:path');
const backend = path.resolve(__dirname, '../apps/backend');
const localRequire = createRequire(path.join(backend, 'package.json'));

const databaseUrl = process.env.CT_VIDEO_SEARCH_BENCH_URL;
const redisUrl = process.env.CT_VIDEO_SEARCH_BENCH_REDIS_URL;
if (!databaseUrl || !redisUrl) throw new Error('Both isolated benchmark URLs are required');
const dbUrl = new URL(databaseUrl);
const cacheUrl = new URL(redisUrl);
if (!['127.0.0.1', 'localhost'].includes(dbUrl.hostname) ||
    dbUrl.pathname !== '/bench_video_search' ||
    !['127.0.0.1', 'localhost'].includes(cacheUrl.hostname) ||
    cacheUrl.protocol !== 'redis:') {
  throw new Error('Benchmark requires a loopback bench_video_search database and loopback Redis');
}
process.env.DATABASE_URL = databaseUrl;
process.env.NODE_ENV = 'test';
process.env.TS_NODE_PROJECT = path.join(backend, 'tsconfig.json');
// Prevent ambient provider settings from overriding the isolated Redis connection.
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
localRequire('reflect-metadata');
localRequire('ts-node/register/transpile-only');
const { PrismaClient } = localRequire('@prisma/client');
const { Module } = localRequire('@nestjs/common');
const { NestFactory } = localRequire('@nestjs/core');
const Redis = localRequire('ioredis');
const { CacheService } = require(path.join(backend, 'src/modules/cache/cache.service'));
const { VideosService } = require(path.join(backend, 'src/modules/videos/videos.service'));
const { SearchController } = require(path.join(backend, 'src/modules/videos/search.controller'));

async function main() {
  const db = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
  const redis = new Redis(redisUrl);
  let sql = [];
  let vectorQueries = 0;
  db.$on('query', (event) => sql.push({ ms: event.duration }));
  const config = { get: (key) => ({
    'redis.url': redisUrl,
    'redis.cachePrefix': 'ct:bench:video-search:' + prefix,
  })[key] };
  const prefix = randomUUID();
  const cache = new CacheService(config);
  if (cache.getStatus().provider !== 'ioredis') throw new Error('Unexpected cache provider');
  const service = new VideosService(db, config, {}, cache, undefined, {
    isEnabled: () => true,
    query: async () => { vectorQueries++; return { ids: [], degraded: false }; },
  });
  class BenchmarkModule {}
  Module({ controllers: [SearchController], providers: [{ provide: VideosService, useValue: service }] })(BenchmarkModule);
  let app;
  const commands = async () => {
    const info = await redis.info('commandstats');
    return Object.fromEntries([...info.matchAll(/^cmdstat_(get|set|incr):calls=(\d+)/gm)]
      .map((match) => [match[1], Number(match[2])]));
  };
  try {
    await db.$connect();
    app = await NestFactory.create(BenchmarkModule, { logger: false });
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    for (const term of ['hebrews', 'prayer']) {
      const samples = [];
      for (let i = 0; i < 11; i++) {
        const before = await commands();
        const vectorBefore = vectorQueries;
        sql = [];
        const start = performance.now();
        const response = await fetch(base + '/api/search?q=' + term + '&limit=20');
        const body = await response.text();
        await new Promise(setImmediate);
        if (!response.ok) throw new Error('Search returned ' + response.status);
        const ms = +(performance.now() - start).toFixed(2);
        const after = await commands();
        samples.push({
          ms, sql: sql.length, sqlMs: sql.reduce((sum, item) => sum + item.ms, 0),
          redis: Object.fromEntries(['get', 'set', 'incr'].map((key) => [key, (after[key] || 0) - (before[key] || 0)])),
          vector: vectorQueries - vectorBefore, bytes: Buffer.byteLength(body),
          hash: createHash('sha256').update(body).digest('hex').slice(0, 12),
        });
      }
      console.log(JSON.stringify({ term, cold: samples[0], warm: samples.slice(1) }));
    }
  } finally {
    if (app) await app.close();
    await cache.onModuleDestroy();
    await db.$disconnect();
    const keys = await redis.keys('ct:bench:video-search:' + prefix + ':*');
    if (keys.length) await redis.del(...keys);
    await redis.quit();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
