/**
 * Copies public catalog records into a newly initialized v2 database.
 * Source is read-only. User accounts, sessions, preferences and activity are excluded.
 */
const { PrismaClient } = require('@prisma/client');
const catalogs = [
  ['Channel', ['id','name','description','thumbnail','subscriberCount','category','language','languages','isActive','createdAt','updatedAt']],
  ['VideoGroup', ['id','name','slug','description','coverUrl','iconName','iconColor','isActive','createdAt','updatedAt']],
  ['Video', ['id','type','mediaKind','title','description','thumbnail','channelId','groupId','channelName','channelThumbnail','channelSubscriberCount','publishedAt','curatedAt','duration','hasCaptions','viewCount','tags','category','createdAt','updatedAt']],
  ['AudioSeries', ['id','title','description','speaker','category','language','coverUrl','channelId','groupId','trackCount','latestPublishedAt','createdAt','updatedAt']],
  ['AudioTrack', ['id','seriesId','title','speaker','durationSeconds','audioUrl','streamUrl','fallbackUrl','ifCoverUrl','thumbnailUrl','youtubeVideoId','publishedAt','scriptureBook','scriptureChapter','scriptureVerse','createdAt','updatedAt']],
];
const quote = name => '"' + name.replace(/"/g, '""') + '"';

async function main() {
  const sourceUrl = process.env.SOURCE_DATABASE_URL;
  const targetUrl = process.env.DATABASE_URL;
  if (process.env.PROD_V2_SEED_CATALOG !== 'true' || !sourceUrl || !targetUrl ||
      !process.env.PROD_V2_BOOTSTRAP_HOST ||
      new URL(targetUrl).hostname !== process.env.PROD_V2_BOOTSTRAP_HOST ||
      new URL(sourceUrl).hostname === new URL(targetUrl).hostname) {
    throw new Error('Explicit approval and distinct source and approved target hosts are required');
  }
  const source = new PrismaClient({ datasources: { db: { url: sourceUrl } } });
  const target = new PrismaClient({ datasources: { db: { url: targetUrl } } });
  try {
    for (const [table] of catalogs) {
      const [count] = await target.$queryRawUnsafe('SELECT count(*)::int AS n FROM ' + quote(table));
      if (count.n) throw new Error('Target catalog is not empty: ' + table);
    }
    for (const [table, allowed] of catalogs) {
      const columns = async db => new Set((await db.$queryRawUnsafe(
        'SELECT column_name FROM information_schema.columns WHERE table_schema = \'public\' AND table_name = $1', table,
      )).map(r => r.column_name));
      const from = await columns(source);
      const to = await columns(target);
      const fields = allowed.filter(field => from.has(field) && to.has(field));
      if (!fields.includes('id')) throw new Error('Missing catalog table: ' + table);
      const names = fields.map(quote).join(', ');
      const selected = fields.map(field => 'x.' + quote(field)).join(', ');
      const publicOnly = table === 'Video'
        ? ' AND "creatorUserId" IS NULL AND "sourceVideoId" IS NULL'
        : '';
      let cursor = '';
      let total = 0;
      while (true) {
        const rows = await source.$queryRawUnsafe(
          'SELECT to_jsonb(t) AS row FROM (SELECT ' + names + ' FROM ' + quote(table) +
          ' WHERE "id" > $1::text' + publicOnly + ' ORDER BY "id" LIMIT 500) t', cursor,
        );
        if (!rows.length) break;
        await target.$executeRawUnsafe(
          'INSERT INTO ' + quote(table) + ' (' + names + ') SELECT ' + selected +
          ' FROM jsonb_populate_recordset(NULL::' + quote(table) + ', $1::jsonb) x ON CONFLICT ("id") DO NOTHING',
          JSON.stringify(rows.map(r => r.row)),
        );
        cursor = rows[rows.length - 1].row.id;
        total += rows.length;
      }
      console.log(table + ': ' + total + ' catalog records processed');
    }
  } finally {
    await Promise.all([source.$disconnect(), target.$disconnect()]);
  }
}
main().catch(error => { console.error(error.code || error.message); process.exitCode = 1; });
