import { Prisma, UserWatchItem } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const limits = [
  ['watch_later', 500], ['video_history', 100], ['favourite_video', 1000],
  ['favourite_short', 1000], ['video_playhead', 200], ['video_completion', null],
  ['audio_playback', 1], ['video_search', 50],
] as const;

export async function loadWatchState(prisma: PrismaService, userId: string) {
  // Each category keeps its own limit and ordering, using the existing indexes.
  const queries = limits.map(([type, limit]) => {
    const activeOnly = type === 'video_playhead' || type === 'audio_playback';
    const order = type === 'video_completion' ? Prisma.sql`"itemId" ASC` : Prisma.sql`"clientUpdatedAt" DESC`;
    return Prisma.sql`(SELECT * FROM "UserWatchItem"
      WHERE "userId" = ${userId} AND "itemType" = ${type}
      ${activeOnly ? Prisma.sql`AND "isDeleted" = false` : Prisma.empty}
      ORDER BY ${order} ${limit === null ? Prisma.empty : Prisma.sql`LIMIT ${limit}`})`;
  });
  const rows = await prisma.$queryRaw<UserWatchItem[]>(Prisma.join(queries, ' UNION ALL '));
  const grouped = new Map<string, UserWatchItem[]>();
  for (const row of rows) {
    const group = grouped.get(row.itemType) ?? [];
    group.push(row);
    grouped.set(row.itemType, group);
  }
  return grouped;
}
