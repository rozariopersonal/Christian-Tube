import { Prisma } from '@prisma/client';

export interface VideoHydrationFilters {
  type: 'VIDEO' | 'SHORT' | 'ALL';
  category?: string;
  channelId?: string;
  channelIds: string[];
  groupId?: string;
  groupIds: string[];
  includeGroups: boolean;
}

export type HydratedVideo = Prisma.VideoGetPayload<{
  include: {
    channel: { select: { id: true; name: true; thumbnail: true; subscriberCount: true } };
    group: { select: { id: true; name: true; iconName: true; iconColor: true } };
  };
}>;

// Fetch videos and their display relations in one statement. Visibility is
// evaluated on every request, including when the candidate IDs came from cache.
export function videoSearchHydrationSql(ids: string[], filters: VideoHydrationFilters): Prisma.Sql {
  const conditions: Prisma.Sql[] = [
    ids.length ? Prisma.sql`v.id IN (${Prisma.join(ids)})` : Prisma.sql`FALSE`,
    Prisma.sql`(
      (v."channelId" IS NOT NULL AND c."isActive" = TRUE)
      OR (v."channelId" IS NULL AND (v."groupId" IS NULL OR g."isActive" = TRUE))
    )`,
  ];
  if (filters.type === 'SHORT') {
    conditions.push(Prisma.sql`v.type = 'SHORT'::"VideoType"`);
  } else {
    conditions.push(Prisma.sql`v."mediaKind" <> 'SONG'::"VideoKind"`);
    if (filters.type !== 'ALL') conditions.push(Prisma.sql`v.type = 'VIDEO'::"VideoType"`);
  }
  if (filters.category && filters.category !== 'All') {
    conditions.push(Prisma.sql`v.category = ${filters.category}`);
  }
  const sources: Prisma.Sql[] = [];
  if (filters.channelId) sources.push(Prisma.sql`v."channelId" = ${filters.channelId}`);
  else if (filters.channelIds.length) sources.push(Prisma.sql`v."channelId" IN (${Prisma.join(filters.channelIds)})`);
  if (filters.groupId) sources.push(Prisma.sql`v."groupId" = ${filters.groupId}`);
  else if (filters.groupIds.length) sources.push(Prisma.sql`v."groupId" IN (${Prisma.join(filters.groupIds)})`);
  else if (filters.includeGroups && (filters.channelId || filters.channelIds.length)) {
    sources.push(Prisma.sql`(v."groupId" IS NOT NULL OR v."channelId" IS NULL)`);
  }
  if (sources.length) conditions.push(Prisma.sql`(${Prisma.join(sources, ' OR ')})`);

  // Keep the scalar fields aligned with the Prisma Video model. The unsupported
  // searchVector is deliberately excluded, as it is in Prisma's Video payload.
  return Prisma.sql`
    SELECT v.id, v.type::text AS type, v."mediaKind"::text AS "mediaKind",
      v.title, v.description, v.thumbnail, v."channelId", v."groupId",
      v."channelName", v."channelThumbnail", v."channelSubscriberCount",
      v."publishedAt", v."curatedAt", v.duration, v."hasCaptions", v."viewCount",
      v.tags, v.category, v.metadata, v."creatorUserId", v."creatorName",
      v."creatorEmail", v."sourceVideoId", v."clipStartTime", v."clipEndTime",
      v."cropOffsetX", v."clippedAt", v."audioUrl", v."audioLastRetryAt",
      v."createdAt", v."updatedAt",
      CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', c.id, 'name', c.name, 'thumbnail', c.thumbnail,
        'subscriberCount', c."subscriberCount"
      ) END AS channel,
      CASE WHEN g.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', g.id, 'name', g.name, 'iconName', g."iconName", 'iconColor', g."iconColor"
      ) END AS "group"
    FROM "Video" v
    LEFT JOIN "Channel" c ON c.id = v."channelId"
    LEFT JOIN "VideoGroup" g ON g.id = v."groupId"
    WHERE ${Prisma.join(conditions, ' AND ')}
  `;
}
