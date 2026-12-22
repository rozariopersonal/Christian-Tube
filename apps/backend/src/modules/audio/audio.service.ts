import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { FullSyncPayloadCache } from './full-sync-payload-cache';
import { AudioCatalogCache } from './audio-catalog-cache';
import { isDeepStrictEqual } from 'node:util';

/** A series plus its (possibly matched) tracks, shaped for the mobile client. */
export interface SeriesSearchResult {
  id: string;
  title: string;
  description: string | null;
  speaker: string | null;
  coverUrl: string | null;
  trackCount: number;
  category: string | null;
  language: string | null;
  channelId: string | null;
  channelName: string | null;
  channelThumbnail: string | null;
  tracks: any[];
}

/** Raw rows from the trigram series query (SELECT column labels). */
interface RawSeriesRow {
  id: string;
  title: string;
  description: string | null;
  speaker: string | null;
  coverUrl: string | null;
  trackCount: number;
  category: string | null;
  language: string | null;
  channelId: string | null;
  channelName: string | null;
  channelThumbnail: string | null;
  score: number;
}

/** Raw rows from the trigram track query (series fields + track fields). */
interface RawTrackRow {
  seriesId: string;
  title: string;
  description: string | null;
  speaker: string | null;
  coverUrl: string | null;
  trackCount: number;
  category: string | null;
  language: string | null;
  channelId: string | null;
  channelName: string | null;
  channelThumbnail: string | null;
  trackId: string;
  trackTitle: string;
  trackSpeaker: string | null;
  trackDurationSeconds: number;
  trackAudioUrl: string;
  trackStreamUrl: string | null;
  trackFallbackUrl: string | null;
  trackCoverUrl: string | null;
  trackThumbnailUrl: string | null;
  trackYoutubeVideoId: string | null;
  trackScriptureBook: string | null;
  trackScriptureChapter: number | null;
  trackScriptureVerse: number | null;
}

@Injectable()
export class AudioService implements OnModuleInit {
  private readonly logger = new Logger(AudioService.name);
  private readonly githubBaseUrl = 'https://cdn.jsdelivr.net/gh/rozariopersonal/Christian-Tube-Releases@main';
  private isSyncing = false;
  private readonly fullSyncPayload = new FullSyncPayloadCache();
  private readonly catalogMemory = new AudioCatalogCache<Awaited<ReturnType<AudioService['getCatalogUncached']>>>();

  /** pg_trgm similarity floor for fuzzy matches (typo tolerance). */
  private readonly fuzzyThreshold = 0.35;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cache?: CacheService,
  ) {}

  /**
   * Self-heal: when the audio tables are empty on boot (fresh DB / new
   * deployment), pull the catalog once from the releases repository so the
   * DB-first read path always has data. Non-blocking; never throws on boot.
   */
  async onModuleInit() {
    try {
      const count = await this.prisma.audioSeries.count();
      if (count === 0) {
        this.logger.log('Audio catalog database is empty; triggering initial sync...');
        this.syncCatalogFromGitHub().catch((err) => {
          this.logger.error(`Initial audio catalog sync failed: ${err.message}`);
        });
      } else {
        this.logger.log(`Audio catalog database already populated (${count} series).`);
      }
    } catch (e: any) {
      this.logger.warn(`Could not verify audio catalog on boot: ${e.message}`);
    }
  }

  /**
   * Syncs the audio catalog from the GitHub releases repo into PostgreSQL.
   * When `force` is true, every series' tracks are re-synced even when
   * `trackCount` has not changed (e.g. after backfilling `durationSeconds`).
   */
  async syncCatalogFromGitHub(force: boolean = false) {
    if (this.isSyncing) {
      this.logger.warn('Sync is already in progress. Skipping...');
      throw new Error('Sync already in progress');
    }
    this.isSyncing = true;
    let catalogChanged = false;
    this.logger.log('Starting sync of Audio Catalog from GitHub...');
    
    try {
      // 1. Fetch manifest.json to get the latest revision
      let revision = 'latest';
      try {
        const manifestRes = await fetch(`${this.githubBaseUrl}/manifest.json`);
        if (manifestRes.ok) {
          const manifest = await manifestRes.json();
          revision = manifest.revision || 'latest';
          this.logger.log(`Using dataset revision: ${revision}`);
        }
      } catch (err) {
        this.logger.warn(`Failed to fetch manifest.json: ${err.message}`);
      }
      
      // 2. Fetch the top-level catalog.json
      const catalogRes = await fetch(`${this.githubBaseUrl}/audio/catalog.json?rv=${revision}`);
      if (!catalogRes.ok) {
        throw new Error(`Failed to fetch catalog.json: ${catalogRes.statusText}`);
      }
      
      const catalog: any[] = await catalogRes.json();
      this.logger.log(`Fetched ${catalog.length} series from catalog.json.`);

      // Load existing channels once so every series can be resolved to its
      // Channel row by slug-of-name (series id is the slugified channel name
      // for channel-backed series). Non-channel series resolve to null.
      const channels = await this.prisma.channel.findMany({
        select: { id: true, name: true, thumbnail: true },
      });
      const channelBySlug = new Map<string, { id: string; thumbnail: string | null }>();
      const channelByName = new Map<string, { id: string; thumbnail: string | null }>();
      for (const ch of channels) {
        channelBySlug.set(this.slugify(ch.name) || ch.name, {
          id: ch.id,
          thumbnail: ch.thumbnail,
        });
        channelByName.set(ch.name.toLowerCase(), {
          id: ch.id,
          thumbnail: ch.thumbnail,
        });
      }

      // Process in sequence to avoid overwhelming the database
      for (const seriesData of catalog) {
        // Find existing series in DB to compare trackCount
        const existingSeries = await this.prisma.audioSeries.findUnique({
          where: { id: seriesData.id },
        });
        const catalogCount = seriesData.trackCount || 0;

        // 3. Resolve the backing Channel (if any) so subscriptions can match
        //    audio series to channels by ID instead of name heuristics.
        const channel = this.resolveChannel(channelBySlug, channelByName, seriesData);
        const channelId = channel?.id ?? null;

        // 3. Upsert the AudioSeries record (trackCount is refined to the real
        //    per-series JSON count inside syncSeriesTracks below)
        const latestPublished = seriesData.latestPublishedAt
          ? new Date(seriesData.latestPublishedAt)
          : null;
        const catalogFields = {
          title: seriesData.title, description: seriesData.description,
          speaker: seriesData.speaker, category: seriesData.category,
          language: seriesData.language, coverUrl: seriesData.coverUrl,
          channelId, trackCount: catalogCount,
          latestPublishedAt: seriesData.latestPublishedAt ? latestPublished : undefined,
        };
        catalogChanged ||= !existingSeries || Object.entries(catalogFields).some(([key, value]) =>
          value !== undefined && !isDeepStrictEqual((existingSeries as any)[key], value));
        await this.prisma.audioSeries.upsert({
          where: { id: seriesData.id },
          create: {
            id: seriesData.id,
            title: seriesData.title,
            description: seriesData.description,
            speaker: seriesData.speaker,
            category: seriesData.category,
            language: seriesData.language,
            coverUrl: seriesData.coverUrl,
            channelId,
            trackCount: catalogCount,
            latestPublishedAt: latestPublished,
          },
          update: {
            title: seriesData.title,
            description: seriesData.description,
            speaker: seriesData.speaker,
            category: seriesData.category,
            language: seriesData.language,
            coverUrl: seriesData.coverUrl,
            channelId,
            trackCount: catalogCount,
            // Only overwrite recency when the catalog actually carries it, so a
            // backfilled DB value is never clobbered by a legacy catalog entry.
            latestPublishedAt: seriesData.latestPublishedAt
              ? latestPublished
              : undefined,
            updatedAt: new Date(),
          },
        });

        // 4. Delta Sync tracks: fetch the series JSON whenever forced, the
        //    published trackCount differs from the stored one (grew OR shrank),
        //    or the series is new. Never skip because a count decreased.
        if (force || !existingSeries || existingSeries.trackCount !== catalogCount) {
          catalogChanged = true;
          this.logger.log(
            `Syncing tracks for series: ${seriesData.id} (${existingSeries?.trackCount ?? 'new'} -> ${catalogCount}${force ? ', forced' : ''})`,
          );
          await this.syncSeriesTracks(seriesData.id, revision);
        }
      }

      this.logger.log('Audio catalog sync completed successfully.');
      catalogChanged = (await this.backfillSeriesRecency(revision)) || catalogChanged;
      this.fullSyncPayload.clear();
      await this.cache?.invalidate('audio');
      return { success: true, count: catalog.length };
    } catch (error) {
      this.logger.error(`Error syncing audio catalog: ${error.message}`);
      throw error;
    } finally {
      if (catalogChanged) await this.cache?.invalidate('audio-catalog');
      this.isSyncing = false;
    }
  }

  /**
   * Resolves the backing YouTube Channel for an audio series.
   *
   * Channel-backed series (category "YouTube") are keyed on a slugified
   * channel name: e.g. series `chennai_cfc` ← channel "CHENNAI CFC". Exact
   * (case-insensitive) name equality wins first, then slug-of-name equality
   * against the series id and the series title. Returns null for sermon/
   * teaching collections that are not attached to a Channel row.
   */
  private resolveChannel(
    channelBySlug: Map<string, { id: string; thumbnail: string | null }>,
    channelByName: Map<string, { id: string; thumbnail: string | null }>,
    seriesData: any,
  ): { id: string; thumbnail: string | null } | null {
    const byExactName = channelByName.get(String(seriesData.title || '').toLowerCase());
    if (byExactName) return byExactName;

    const slug = this.slugify(seriesData.title);
    if (slug && channelBySlug.has(slug)) return channelBySlug.get(slug)!;

    const idSlug = this.slugify(seriesData.id);
    if (idSlug && channelBySlug.has(idSlug)) return channelBySlug.get(idSlug)!;

    return null;
  }

  /** Lowercase ASCII slug used to key channel names (mirrors release data). */
  private slugify(value: string): string {
    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  /**
   * One-time recency backfill for legacy series. Series rows whose
   * latestPublishedAt is still NULL were created from catalog entries that
   * predate the recency field; their per-series JSON already carries track
   * publishedAt values, so we derive the latest one directly. Once populated,
   * a series is skipped on every future sync.
   */
  private async backfillSeriesRecency(revision: string = 'latest') {
    const stale = (await this.prisma.audioSeries.findMany({
      where: {
        latestPublishedAt: null,
        groupId: null,
        NOT: { id: { startsWith: 'grp-' } },
      },
      select: { id: true },
    })) ?? [];
    if (stale.length === 0) return false;

    this.logger.log(`Backfilling recency for ${stale.length} series...`);
    for (const { id } of stale) {
      try {
        const res = await fetch(`${this.githubBaseUrl}/audio/series/${id}.json?rv=${revision}`);
        if (!res.ok) continue;
        const seriesJson: any = await res.json();
        const tracks: any[] = seriesJson.tracks || [];
        const latestTs = tracks.reduce<number>(
          (acc, t) =>
            t.publishedAt ? Math.max(acc, new Date(t.publishedAt).getTime()) : acc,
          0,
        );
        if (latestTs > 0) {
          await this.prisma.audioSeries.update({
            where: { id },
            data: { latestPublishedAt: new Date(latestTs) },
          });
        }
      } catch (error) {
        this.logger.warn(`Recency backfill failed for series ${id}: ${error.message}`);
      }
    }
    return true;
  }

  private async syncSeriesTracks(seriesId: string, revision: string = 'latest') {
    try {
      const seriesRes = await fetch(`${this.githubBaseUrl}/audio/series/${seriesId}.json?rv=${revision}`);
      if (!seriesRes.ok) {
        this.logger.warn(`Failed to fetch series JSON for ${seriesId}`);
        return;
      }

      const seriesJson: any = await seriesRes.json();
      const tracks: any[] = seriesJson.tracks || [];

      // Batch replace tracks for the series. The delete always runs so tracks
      // removed upstream are pruned; createMany is skipped when empty so a
      // series that legitimately shrinks to zero still clears its rows.
      const deleteTracks = this.prisma.audioTrack.deleteMany({
        where: { seriesId: seriesId },
      });
      await this.prisma.$transaction([
        deleteTracks,
        ...(tracks.length > 0
          ? [
              this.prisma.audioTrack.createMany({
                data: tracks.map((track) => ({
                  id: track.id,
                  seriesId: seriesId,
                  title: track.title,
                  speaker: track.speaker,
                  durationSeconds: track.durationSeconds || 0,
                  audioUrl: track.audioUrl,
                  streamUrl: track.streamUrl,
                  fallbackUrl: track.fallbackUrl,
                  ifCoverUrl: track.ifCoverUrl,
                  thumbnailUrl: track.thumbnailUrl,
                  youtubeVideoId: track.youtubeVideoId,
                  publishedAt: track.publishedAt
                    ? new Date(track.publishedAt)
                    : undefined,
                  scriptureBook: track.scriptureBook,
                  scriptureChapter: track.scriptureChapter,
                  scriptureVerse: track.scriptureVerse,
                  updatedAt: new Date(),
                })),
              }),
            ]
          : []),
      ]);

      // Keep the stored trackCount authoritative: derive it from the real
      // per-series JSON so the sync endpoint never serves a stale count, and
      // refresh series recency from the same source of truth.
      const latestTs = tracks.reduce<number>(
        (acc, t) =>
          t.publishedAt ? Math.max(acc, new Date(t.publishedAt).getTime()) : acc,
        0,
      );
      await this.prisma.audioSeries.update({
        where: { id: seriesId },
        data: {
          trackCount: tracks.length,
          latestPublishedAt: latestTs > 0 ? new Date(latestTs) : undefined,
        },
      });

      this.logger.log(`Replaced ${tracks.length} tracks for series ${seriesId}`);
    } catch (error) {
      this.logger.error(`Error syncing tracks for ${seriesId}: ${error.message}`);
    }
  }
  
  /**
   * Retrieves the catalog for the mobile app to sync locally.
   * If `since` is provided, only returns tracks modified after that timestamp.
   */
  async getSyncData(sinceTimestamp?: number, compact = false) {
    if (sinceTimestamp) {
      const date = new Date(sinceTimestamp);
      if (compact) return this.getCompactSyncData(date);
      // Include series whose row changed (title/count/metadata) even when no
      // individual track row changed, so mobile never keeps a stale trackCount.
      const changedSeries = await this.prisma.audioSeries.findMany({
        where: {
          updatedAt: { gt: date },
          OR: [{ groupId: null }, { group: { isActive: true } }],
        },
        include: {
          channel: { select: { name: true, thumbnail: true } },
          group: { select: { name: true, iconName: true, iconColor: true } },
        },
        orderBy: { updatedAt: 'desc' },
      });
      const newTracks = await this.prisma.audioTrack.findMany({
        where: {
          updatedAt: { gt: date },
          series: { OR: [{ groupId: null }, { group: { isActive: true } }] },
        },
        include: {
          series: {
            include: {
              channel: { select: { name: true, thumbnail: true } },
              group: { select: { name: true, iconName: true, iconColor: true } },
            },
          },
        },
      });
      // The mobile app expects a list of AudioSeries with tracks populated
      const seriesMap = new Map<string, any>();
      for (const { channel, group, ...series } of changedSeries) {
        seriesMap.set(series.id, {
          ...series,
          channelName: channel?.name ?? null,
          channelThumbnail: channel?.thumbnail ?? null,
          groupName: group?.name ?? null,
          groupIconName: group?.iconName ?? null,
          groupIconColor: group?.iconColor ?? null,
          tracks: [],
        });
      }
      for (const track of newTracks) {
        if (!seriesMap.has(track.seriesId)) {
          const { channel, group, ...series } = track.series as any;
          seriesMap.set(track.seriesId, {
            ...series,
            channelName: channel?.name ?? null,
            channelThumbnail: channel?.thumbnail ?? null,
            groupName: group?.name ?? null,
            groupIconName: group?.iconName ?? null,
            groupIconColor: group?.iconColor ?? null,
            tracks: [],
          });
        }
        seriesMap.get(track.seriesId).tracks.push(track);
      }
      return Array.from(seriesMap.values());
    } else {
      return this.getFullSyncDataUncached();
    }
  }

  // Fetch each series once and keep tracks flat for clients that opt in.
  private async getCompactSyncData(date: Date) {
    const tracks = await this.prisma.audioTrack.findMany({
      where: {
        updatedAt: { gt: date },
        series: { OR: [{ groupId: null }, { group: { isActive: true } }] },
      },
    });
    const seriesIds = [...new Set(tracks.map((track) => track.seriesId))];
    const seriesRows = await this.prisma.audioSeries.findMany({
      where: {
        AND: [
          { OR: [{ groupId: null }, { group: { isActive: true } }] },
          { OR: [{ updatedAt: { gt: date } }, { id: { in: seriesIds } }] },
        ],
      },
      include: {
        channel: { select: { name: true, thumbnail: true } },
        group: { select: { name: true, iconName: true, iconColor: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    const seriesMap = new Map(seriesRows.map(({ channel, group, ...series }) => [series.id, {
      ...series,
      channelName: channel?.name ?? null,
      channelThumbnail: channel?.thumbnail ?? null,
      groupName: group?.name ?? null,
      groupIconName: group?.iconName ?? null,
      groupIconColor: group?.iconColor ?? null,
      tracks: [] as typeof tracks,
    }]));
    for (const track of tracks) seriesMap.get(track.seriesId)?.tracks.push(track);
    return [...seriesMap.values()];
  }

  async getFullSyncPayload(gzip: boolean): Promise<Buffer> {
    const version = this.cache ? await this.cache.getLocalCacheVersion('audio') : undefined;
    const body = await this.fullSyncPayload.get(version, () => this.getFullSyncDataUncached());
    return gzip ? body : this.fullSyncPayload.decode(body);
  }

  private async getFullSyncDataUncached() {
    const seriesRows = await this.prisma.audioSeries.findMany({
      where: { OR: [{ groupId: null }, { group: { isActive: true } }] },
      include: {
        tracks: true,
        channel: { select: { name: true, thumbnail: true } },
        group: { select: { name: true, iconName: true, iconColor: true } },
      },
      orderBy: { title: 'asc' },
    });
    return seriesRows.map(({ channel, group, ...series }) => ({
      ...series,
      channelName: channel?.name ?? null,
      channelThumbnail: channel?.thumbnail ?? null,
      groupName: group?.name ?? null,
      groupIconName: group?.iconName ?? null,
      groupIconColor: group?.iconColor ?? null,
    }));
  }

  /**
   * Fuzzy (typo-tolerant) search over series and tracks, grouped by series.
   *
   * Uses Postgres pg_trgm `word_similarity` for fuzzy hits, with exact
   * substring (ILIKE) matches boosted above them, ranked by score. Degrades
   * to plain substring search when the trigram extension is unavailable or
   * the term is too short for trigram matching to be reliable.
   */
  async searchCatalog(query: string, limit: number = 20) {
    const clean = query.trim();
    if (!clean) return [];

    const maxLimit = Math.max(1, Math.min(limit, 50));
    if (this.cache) {
      const normalized = clean.toLowerCase();
      return this.cache.getOrSet('audio', `search:${maxLimit}:${normalized}`, 3600, () =>
        this.searchCatalogUncached(clean, maxLimit),
      );
    }
    return this.searchCatalogUncached(clean, maxLimit);
  }

  private async searchCatalogUncached(clean: string, maxLimit: number) {
    if (clean.length < 3) {
      return this.substringSearchCatalog(clean, maxLimit);
    }

    try {
      return await this.trigramSearchCatalog(clean, maxLimit);
    } catch (error: any) {
      this.logger.warn(
        `Trigram fuzzy search unavailable (${error?.message}); falling back to substring search.`,
      );
      return this.substringSearchCatalog(clean, maxLimit);
    }
  }

  private async trigramSearchCatalog(clean: string, limit: number) {
    return this.prisma.$transaction(async tx => {
      // Use the trigram indexes to find candidates, then apply the exact score threshold.
      await tx.$executeRawUnsafe("SET LOCAL pg_trgm.word_similarity_threshold = 0.34");
      return this.queryTrigramCatalog(tx, clean, limit);
    });
  }

  private async queryTrigramCatalog(tx: Prisma.TransactionClient, clean: string, limit: number) {
    const seriesRows = await tx.$queryRaw<RawSeriesRow[]>(Prisma.sql`
      SELECT
        s.id, s.title, s.description, s.speaker,
        s."coverUrl", s."trackCount", s.category, s.language,
        s."channelId", c.name AS "channelName", c.thumbnail AS "channelThumbnail",
        s."groupId", g.name AS "groupName", g."iconName" AS "groupIconName", g."iconColor" AS "groupIconColor",
        CASE
          WHEN s.title ILIKE '%' || ${clean} || '%' THEN 2
          WHEN s.speaker ILIKE '%' || ${clean} || '%' OR s.description ILIKE '%' || ${clean} || '%' THEN 1
          ELSE 0
        END
        + GREATEST(
          COALESCE(word_similarity(lower(${clean}), lower(COALESCE(s.title, ''))), 0),
          COALESCE(word_similarity(lower(${clean}), lower(COALESCE(s.speaker, ''))), 0),
          COALESCE(word_similarity(lower(${clean}), lower(COALESCE(s.description, ''))), 0)
        ) AS score
      FROM "AudioSeries" s
      LEFT JOIN "Channel" c ON c.id = s."channelId"
      LEFT JOIN "VideoGroup" g ON g.id = s."groupId"
      WHERE
        (s."groupId" IS NULL OR g."isActive" = true)
        AND (
          s.title ILIKE '%' || ${clean} || '%'
          OR s.speaker ILIKE '%' || ${clean} || '%'
          OR s.description ILIKE '%' || ${clean} || '%'
          OR (s.title %> ${clean} AND word_similarity(lower(${clean}), lower(COALESCE(s.title, ''))) > ${this.fuzzyThreshold})
          OR (s.speaker %> ${clean} AND word_similarity(lower(${clean}), lower(COALESCE(s.speaker, ''))) > ${this.fuzzyThreshold})
          OR (s.description %> ${clean} AND word_similarity(lower(${clean}), lower(COALESCE(s.description, ''))) > ${this.fuzzyThreshold})
        )
      ORDER BY score DESC, s.title ASC
      LIMIT ${limit}
    `);

    const trackRows = await tx.$queryRaw<RawTrackRow[]>(Prisma.sql`
      SELECT
        s.id AS "seriesId", s.title, s.description, s.speaker,
        s."coverUrl", s."trackCount", s.category, s.language,
        s."channelId", c.name AS "channelName", c.thumbnail AS "channelThumbnail",
        s."groupId", g.name AS "groupName", g."iconName" AS "groupIconName", g."iconColor" AS "groupIconColor",
        t.id AS "trackId", t.title AS "trackTitle", t.speaker AS "trackSpeaker",
        t."durationSeconds" AS "trackDurationSeconds", t."audioUrl" AS "trackAudioUrl",
        t."streamUrl" AS "trackStreamUrl", t."fallbackUrl" AS "trackFallbackUrl",
        t."ifCoverUrl" AS "trackCoverUrl", t."thumbnailUrl" AS "trackThumbnailUrl",
        t."youtubeVideoId" AS "trackYoutubeVideoId", t."scriptureBook" AS "trackScriptureBook",
        t."scriptureChapter" AS "trackScriptureChapter", t."scriptureVerse" AS "trackScriptureVerse",
        CASE WHEN t.title ILIKE '%' || ${clean} || '%' THEN 1 ELSE 0 END
          + GREATEST(
            COALESCE(word_similarity(lower(${clean}), lower(COALESCE(t.title, ''))), 0),
            COALESCE(word_similarity(lower(${clean}), lower(COALESCE(t.speaker, ''))), 0)
          ) AS score
      FROM "AudioTrack" t
      JOIN "AudioSeries" s ON s.id = t."seriesId"
      LEFT JOIN "Channel" c ON c.id = s."channelId"
      LEFT JOIN "VideoGroup" g ON g.id = s."groupId"
      WHERE
        (s."groupId" IS NULL OR g."isActive" = true)
        AND (
          t.title ILIKE '%' || ${clean} || '%'
          OR t.speaker ILIKE '%' || ${clean} || '%'
          OR (t.title %> ${clean} AND word_similarity(lower(${clean}), lower(COALESCE(t.title, ''))) > ${this.fuzzyThreshold})
          OR (t.speaker %> ${clean} AND word_similarity(lower(${clean}), lower(COALESCE(t.speaker, ''))) > ${this.fuzzyThreshold})
        )
      ORDER BY score DESC, s.title ASC
      LIMIT ${Math.min(limit * 3, 60)}
    `);

    const seriesMap = new Map<string, SeriesSearchResult>();

    for (const s of seriesRows) {
      seriesMap.set(s.id, this.projectSeries(s));
    }

    for (const r of trackRows) {
      if (!seriesMap.has(r.seriesId)) {
        seriesMap.set(r.seriesId, this.projectSeries(r));
      }
      const entry = seriesMap.get(r.seriesId)!;
      entry.tracks.push({
        id: r.trackId,
        seriesId: r.seriesId,
        seriesTitle: r.title,
        title: r.trackTitle,
        speaker: r.trackSpeaker ?? '',
        durationSeconds: r.trackDurationSeconds,
        audioUrl: r.trackAudioUrl,
        streamUrl: r.trackStreamUrl,
        fallbackUrl: r.trackFallbackUrl,
        coverUrl: r.trackCoverUrl,
        thumbnailUrl: r.trackThumbnailUrl,
        youtubeVideoId: r.trackYoutubeVideoId,
        scriptureBook: r.trackScriptureBook,
        scriptureChapter: r.trackScriptureChapter,
        scriptureVerse: r.trackScriptureVerse,
      });
    }

    return Array.from(seriesMap.values());
  }

  private projectSeries(
    row: {
      id?: string;
      seriesId?: string;
      title: string;
      description: string | null;
      speaker: string | null;
      coverUrl: string | null;
      trackCount: number;
      category: string | null;
      language: string | null;
      channelId?: string | null;
      channelName?: string | null;
      channelThumbnail?: string | null;
      groupId?: string | null;
      groupName?: string | null;
      groupIconName?: string | null;
      groupIconColor?: string | null;
    },
  ): SeriesSearchResult {
    return {
      id: row.id ?? row.seriesId!,
      title: row.title,
      description: row.description,
      speaker: row.speaker,
      coverUrl: row.coverUrl,
      trackCount: row.trackCount,
      category: row.category,
      language: row.language,
      channelId: row.channelId ?? null,
      channelName: row.channelName ?? null,
      channelThumbnail: row.channelThumbnail ?? null,
      groupId: row.groupId ?? null,
      groupName: row.groupName ?? null,
      groupIconName: row.groupIconName ?? null,
      groupIconColor: row.groupIconColor ?? null,
      tracks: [],
    } as SeriesSearchResult;
  }

  private async substringSearchCatalog(clean: string, limit: number) {
    const tracks = await this.prisma.audioTrack.findMany({
      where: {
        series: { OR: [{ groupId: null }, { group: { isActive: true } }] },
        OR: [
          { title: { contains: clean, mode: 'insensitive' } },
          { speaker: { contains: clean, mode: 'insensitive' } },
        ],
      },
      take: limit,
      include: { series: { include: { channel: true, group: true } } },
    });

    const seriesMatches = await this.prisma.audioSeries.findMany({
      where: {
        AND: [
          { OR: [{ groupId: null }, { group: { isActive: true } }] },
          {
            OR: [
              { title: { contains: clean, mode: 'insensitive' } },
              { speaker: { contains: clean, mode: 'insensitive' } },
              { description: { contains: clean, mode: 'insensitive' } },
            ],
          },
        ],
      },
      take: limit,
      include: { channel: true, group: true },
    });

    const seriesMap = new Map<string, SeriesSearchResult>();

    for (const s of seriesMatches) {
      seriesMap.set(
        s.id,
        this.fromSeriesRow(s, { ...s, tracks: [] }),
      );
    }

    for (const track of tracks) {
      if (!seriesMap.has(track.seriesId)) {
        seriesMap.set(
          track.seriesId,
          this.fromSeriesRow(track.series, { ...track.series, tracks: [] }),
        );
      }
      seriesMap.get(track.seriesId)!.tracks.push(track);
    }

    return Array.from(seriesMap.values());
  }

  /** Flatten a series row (with its channel relation) into a search result. */
  private fromSeriesRow(
    series: any,
    full: any,
  ): SeriesSearchResult {
    return {
      id: full.id,
      title: full.title,
      description: full.description,
      speaker: full.speaker,
      coverUrl: full.coverUrl,
      trackCount: full.trackCount,
      category: full.category,
      language: full.language,
      channelId: series.channelId ?? null,
      channelName: series.channel?.name ?? null,
      channelThumbnail: series.channel?.thumbnail ?? null,
      groupId: series.groupId ?? null,
      groupName: series.group?.name ?? null,
      groupIconName: series.group?.iconName ?? null,
      groupIconColor: series.group?.iconColor ?? null,
      tracks: [],
    } as SeriesSearchResult;
  }

  /**
   * DB-first catalog read. Mirrors the shape of the legacy `audio/catalog.json`
   * (a list of series WITHOUT inline tracks) so mobile clients that previously
   * fetched from the releases CDN now consume the database instead.
   */
  async getCatalog() {
    if (!this.cache) return this.getCatalogUncached();

    const version = await this.cache.getLocalCacheVersion('audio-catalog');
    return this.catalogMemory.get(version, () =>
      this.cache.getOrSet('audio-catalog', 'catalog', 7 * 86400, () =>
        this.getCatalogUncached(),
      ),
    );
  }

  private async getCatalogUncached() {
    const rows = await this.prisma.audioSeries.findMany({
      where: { OR: [{ groupId: null }, { group: { isActive: true } }] },
      orderBy: { title: 'asc' },
      select: {
        id: true,
        title: true,
        description: true,
        speaker: true,
        coverUrl: true,
        trackCount: true,
        latestPublishedAt: true,
        category: true,
        language: true,
        channelId: true,
        groupId: true,
        channel: { select: { name: true, thumbnail: true } },
        group: { select: { name: true, iconName: true, iconColor: true } },
      },
    });
    return rows.map(({ channel, group, ...series }) => ({
      ...series,
      channelName: channel?.name ?? null,
      channelThumbnail: channel?.thumbnail ?? null,
      groupName: group?.name ?? null,
      groupIconName: group?.iconName ?? null,
      groupIconColor: group?.iconColor ?? null,
    }));
  }

  /**
   * DB-first series read. Mirrors the shape of the legacy
   * `audio/series/{id}.json` (a series with its `tracks` inline). Mobile
   * `AudioTrack.fromJson` expects `seriesTitle` and `coverUrl` on each track,
   * which the table does not store directly — derived here from the series.
   * Returns `null` when the series does not exist.
   */
  async getSeries(
    id: string,
    opts?: { page?: number; limit?: number; sort?: string; q?: string },
  ) {
    const cleanQ = (opts?.q ?? '').trim();
    const isPaginatedOrFiltered =
      opts?.page !== undefined ||
      opts?.limit !== undefined ||
      cleanQ.length > 0 ||
      (opts?.sort !== undefined && opts.sort.trim().length > 0);

    if (!isPaginatedOrFiltered) {
      if (this.cache) {
        return this.cache.getOrSet('audio', `series:${id}`, 86400, () =>
          this.getSeriesUncached(id),
        );
      }
      return this.getSeriesUncached(id);
    }

    const page = Math.max(1, opts?.page ?? 1);
    const limit = Math.min(100, Math.max(1, opts?.limit ?? 50));
    const sort =
      opts?.sort === 'oldest' || opts?.sort === 'az' ? opts.sort : 'newest';
    const cacheKey = `series:${id}:p${page}:l${limit}:s${sort}:q${cleanQ.toLowerCase()}`;

    if (this.cache) {
      return this.cache.getOrSet('audio', cacheKey, 86400, () =>
        this.getSeriesPageUncached(id, { page, limit, sort, q: cleanQ }),
      );
    }
    return this.getSeriesPageUncached(id, { page, limit, sort, q: cleanQ });
  }

  private mapTrackDto(track: any, seriesTitle: string) {
    return {
      id: track.id,
      seriesId: track.seriesId,
      seriesTitle,
      title: track.title,
      speaker: track.speaker,
      durationSeconds: track.durationSeconds,
      audioUrl: track.audioUrl,
      streamUrl: track.streamUrl,
      fallbackUrl: track.fallbackUrl,
      coverUrl: track.ifCoverUrl,
      ifCoverUrl: track.ifCoverUrl,
      thumbnailUrl: track.thumbnailUrl,
      youtubeVideoId: track.youtubeVideoId,
      publishedAt: track.publishedAt ?? null,
      scriptureBook: track.scriptureBook,
      scriptureChapter: track.scriptureChapter,
      scriptureVerse: track.scriptureVerse,
    };
  }

  private async getSeriesPageUncached(
    id: string,
    opts: { page: number; limit: number; sort: 'newest' | 'oldest' | 'az'; q: string },
  ) {
    const series = await this.prisma.audioSeries.findUnique({
      where: { id },
      include: {
        channel: { select: { name: true, thumbnail: true } },
        group: { select: { name: true, iconName: true, iconColor: true, isActive: true } },
      },
    });
    if (!series || (series.groupId && series.group?.isActive === false)) return null;

    const where: Prisma.AudioTrackWhereInput = opts.q
      ? {
          seriesId: id,
          OR: [
            { title: { contains: opts.q, mode: 'insensitive' } },
            { speaker: { contains: opts.q, mode: 'insensitive' } },
            { youtubeVideoId: { contains: opts.q, mode: 'insensitive' } },
          ],
        }
      : { seriesId: id };

    const orderBy: Prisma.AudioTrackOrderByWithRelationInput[] =
      opts.sort === 'oldest'
        ? [{ publishedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
        : opts.sort === 'az'
          ? [{ title: 'asc' }, { id: 'asc' }]
          : [{ publishedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }];

    const skip = (opts.page - 1) * opts.limit;
    const [totalTracks, tracks] = await Promise.all([
      this.prisma.audioTrack.count({ where }),
      this.prisma.audioTrack.findMany({
        where,
        orderBy,
        skip,
        take: opts.limit,
      }),
    ]);

    return {
      id: series.id,
      title: series.title,
      description: series.description,
      speaker: series.speaker,
      coverUrl: series.coverUrl,
      trackCount: series.trackCount,
      category: series.category,
      language: series.language,
      channelId: series.channelId,
      channelName: series.channel?.name ?? null,
      channelThumbnail: series.channel?.thumbnail ?? null,
      groupId: series.groupId ?? null,
      groupName: series.group?.name ?? null,
      groupIconName: series.group?.iconName ?? null,
      groupIconColor: series.group?.iconColor ?? null,
      totalTracks,
      page: opts.page,
      limit: opts.limit,
      hasMore: skip + tracks.length < totalTracks,
      tracks: tracks.map((t) => this.mapTrackDto(t, series.title)),
    };
  }

  private async getSeriesUncached(id: string) {
    const series = await this.prisma.audioSeries.findUnique({
      where: { id },
      include: {
        tracks: {
          orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        },
        channel: true,
        group: true,
      },
    });
    if (!series || (series.groupId && series.group?.isActive === false)) return null;

    return {
      id: series.id,
      title: series.title,
      description: series.description,
      speaker: series.speaker,
      coverUrl: series.coverUrl,
      trackCount: series.trackCount,
      category: series.category,
      language: series.language,
      channelId: series.channelId,
      channelName: series.channel?.name ?? null,
      channelThumbnail: series.channel?.thumbnail ?? null,
      groupId: series.groupId ?? null,
      groupName: series.group?.name ?? null,
      groupIconName: series.group?.iconName ?? null,
      groupIconColor: series.group?.iconColor ?? null,
      tracks: series.tracks.map((track) =>
        this.mapTrackDto(track, series.title),
      ),
    };
  }

  /**
   * Directly finds a track by its associated YouTube Video ID.
   * Returns null if not found.
   */
  async findTrackByYoutubeId(videoId: string) {
    if (!videoId) return null;
    if (this.cache) {
      return this.cache.getOrSet('audio', `yt:${videoId}`, 86400, () =>
        this.findTrackByYoutubeIdUncached(videoId),
      );
    }
    return this.findTrackByYoutubeIdUncached(videoId);
  }

  private async findTrackByYoutubeIdUncached(videoId: string) {
    const track = await this.prisma.audioTrack.findFirst({
      where: {
        youtubeVideoId: videoId,
        series: { OR: [{ groupId: null }, { group: { isActive: true } }] },
      },
      include: {
        series: {
          include: {
            channel: { select: { name: true, thumbnail: true } },
            group: { select: { name: true, iconName: true, iconColor: true } },
          },
        },
      },
    });
    if (!track) return null;

    return {
      id: track.id,
      seriesId: track.seriesId,
      seriesTitle: track.series?.title ?? '',
      title: track.title,
      speaker: track.speaker,
      durationSeconds: track.durationSeconds,
      audioUrl: track.audioUrl,
      streamUrl: track.streamUrl,
      fallbackUrl: track.fallbackUrl,
      coverUrl: track.ifCoverUrl,
      ifCoverUrl: track.ifCoverUrl,
      thumbnailUrl: track.thumbnailUrl,
      youtubeVideoId: track.youtubeVideoId,
      scriptureBook: track.scriptureBook,
      scriptureChapter: track.scriptureChapter,
      scriptureVerse: track.scriptureVerse,
      channelId: track.series?.channelId ?? null,
      channelName: track.series?.channel?.name ?? track.series?.group?.name ?? track.series?.title ?? null,
      channelThumbnail: track.series?.channel?.thumbnail ?? null,
      groupId: track.series?.groupId ?? null,
      groupName: track.series?.group?.name ?? null,
      groupIconName: track.series?.group?.iconName ?? null,
      groupIconColor: track.series?.group?.iconColor ?? null,
    };
  }
}
