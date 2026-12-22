// One-time, resumable copy into the V2-owned video namespace. No V1 database access.
const { PrismaClient } = require('@prisma/client');
const TARGET = 'christian_tube_prod_v2_videos';
const SOURCE = 'videos';

function reusableVector(record, document) {
  if (!record || record.data !== document.data || !Array.isArray(record.vector) ||
      record.vector.length !== 1024 || !Array.isArray(record.sparseVector?.indices) ||
      !Array.isArray(record.sparseVector?.values)) return null;
  return { id: document.id, vector: record.vector, sparseVector: record.sparseVector,
    data: document.data, metadata: document.metadata };
}

async function run(env) {
  const db = new URL(env.DATABASE_URL);
  const prismaApproved = db.hostname === 'pooled.db.prisma.io' && env.PROD_V2_DATABASE_USER &&
    decodeURIComponent(db.username) === env.PROD_V2_DATABASE_USER && db.pathname === '/postgres';
  const url = (env.UPSTASH_VECTOR_REST_URL || '').replace(/\/+$/, '');
  const token = env.UPSTASH_VECTOR_REST_TOKEN;
  if ((!prismaApproved && !/^ep-misty-queen-boz3phuo(?:-pooler)?\./.test(db.hostname)) ||
      !url.startsWith('https://') || !token) throw new Error('Approved V2 database and vector credentials required');
  const apply = env.PROD_V2_VIDEO_VECTOR_APPLY === 'true';
  const sample = !apply && env.PROD_V2_VIDEO_VECTOR_SAMPLE === 'true';
  if (apply && env.PROD_V2_VIDEO_VECTOR_TARGET !== TARGET) throw new Error('Target approval required');
  async function request(path, body) {
    for (let attempt = 0; attempt < 7; attempt++) {
      let response;
      try {
        response = await fetch(url + path, { method: body ? 'POST' : 'GET',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60000) });
      } catch { /* Retry network errors. */ }
      if (response?.ok) {
        const result = await response.json();
        if (result.error || result.result === undefined) throw new Error('Invalid vector response');
        return result.result;
      }
      if (response && response.status !== 429 && response.status < 500) {
        throw new Error('Vector request failed with HTTP ' + response.status);
      }
      if (attempt < 6) await new Promise(resolve => setTimeout(resolve, Math.min(20000, 500 * 2 ** attempt)));
    }
    throw new Error('Vector request retries exhausted');
  }
  const info = await request('/info');
  if (info.dimension !== 1024 || info.indexType !== 'HYBRID' || !info.namespaces[SOURCE]) {
    throw new Error('Expected the 1024-dimensional hybrid video index');
  }
  const prisma = new PrismaClient();
  const { VideoVectorService } = require('../dist/modules/video-vector/video-vector.service');
  const builder = new VideoVectorService({ get: () => undefined });
  const counts = { scanned: 0, existing: 0, copied: 0, embedded: 0 };
  try {
    async function processPage(videos) {
      counts.scanned += videos.length;
      const ids = videos.map(v => v.id);
      const found = await request('/fetch/' + TARGET, { ids, includeVectors: false, includeMetadata: false });
      if (!Array.isArray(found)) throw new Error('Invalid target fetch');
      const existing = new Set(found.filter(Boolean).map(v => v.id));
      const missing = videos.filter(v => !existing.has(v.id));
      counts.existing += videos.length - missing.length;
      if (missing.length) {
        const source = await request('/fetch/' + SOURCE, { ids: missing.map(v => v.id),
          includeVectors: true, includeMetadata: true, includeData: true });
        if (!Array.isArray(source)) throw new Error('Invalid source fetch');
        const sourceById = new Map(source.filter(Boolean).map(v => [v.id, v]));
        const docs = missing.map(v => builder.buildDocument(v));
        const copies = [], embeddings = [];
        for (const doc of docs) {
          const vector = reusableVector(sourceById.get(doc.id), doc);
          if (vector) copies.push(vector);
          else embeddings.push({ id: doc.id, data: doc.data, metadata: doc.metadata });
        }
        counts.copied += copies.length;
        counts.embedded += embeddings.length;
        if (apply) {
          if (copies.length && await request('/upsert/' + TARGET, copies) !== 'Success') throw new Error('Copy failed');
          if (embeddings.length && await request('/upsert-data/' + TARGET, embeddings) !== 'Success') throw new Error('Embedding failed');
          // The normal writer uses the same document hash for future incremental updates.
          await prisma.$executeRawUnsafe(
            `INSERT INTO "VideoPipelineStatus" ("videoId", "embedding", "updatedAt")
             SELECT v.id, jsonb_build_object('upstashHash', u.hash), CURRENT_TIMESTAMP
             FROM unnest($1::text[], $2::text[]) AS u(id, hash) JOIN "Video" v ON v.id = u.id
             ON CONFLICT ("videoId") DO UPDATE SET
               "embedding" = COALESCE("VideoPipelineStatus"."embedding", '{}'::jsonb)
                 || jsonb_build_object('upstashHash', EXCLUDED."embedding"->>'upstashHash'),
               "updatedAt" = CURRENT_TIMESTAMP`, docs.map(d => d.id), docs.map(d => d.hash));
        }
      }
    }
    let cursor;
    while (true) {
      const videos = await prisma.video.findMany({
        where: { creatorUserId: null, sourceVideoId: null },
        orderBy: { id: 'asc' }, take: sample ? 100 : 600,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: { id: true, title: true, description: true, channelId: true, channelName: true,
          groupId: true, group: { select: { name: true } }, mediaKind: true, type: true,
          category: true, tags: true, metadata: true, publishedAt: true },
      });
      if (!videos.length) break;
      cursor = videos[videos.length - 1].id;
      const pages = [];
      for (let i = 0; i < videos.length; i += 100) pages.push(processPage(videos.slice(i, i + 100)));
      const results = await Promise.allSettled(pages);
      const failed = results.find(r => r.status === 'rejected');
      if (failed) throw failed.reason;
      console.log(JSON.stringify(counts));
      if (sample) break;
    }
    console.log(JSON.stringify({ ...counts, applied: apply }));
  } finally { await prisma.$disconnect(); }
}

module.exports = { reusableVector, run };
if (require.main === module) run(process.env).catch(error => {
  console.error('V2 vector cutover failed', error.message?.startsWith('Approved') ? error.message : '');
  process.exitCode = 1;
});
