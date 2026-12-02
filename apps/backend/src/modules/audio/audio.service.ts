import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import {
  AUDIO_CAPABILITIES,
  AudioBookFacetCount,
  AudioBrowseParams,
  AudioCatalog,
  AudioChannelSummaryDto,
  AudioFacetCount,
  AudioPaginatedResponse,
  AudioSearchAllResponse,
  AudioSearchParams,
  AudioSearchTypedResponse,
  AudioSeriesDetailDto,
  AudioSeriesDto,
  AudioShelfDto,
  AudioTrackDto,
  ParsedScriptureQuery,
  StreamResolutionDto,
} from './audio.types';
import {
  buildRequestFingerprint,
  decodeAudioCursor,
  encodeAudioCursor,
} from './audio-cursor.helper';
import {
  CanonicalSeriesHashInput,
  CanonicalTrackHashInput,
  computeSeriesMetadataHash,
  computeTrackMetadataHash,
  getBibleBookMatchTokens,
  humanizeTopicLabel,
  mapLegacyCategoryToCollectionType,
  mapLegacyCategoryToContentKind,
  normalizeLanguageCode,
  normalizeLanguages,
  normalizeScriptureReferences,
  normalizeTopics,
  parseScriptureQuery,
  resolveBibleBook,
  slugifyTopic,
} from './audio-taxonomy.helper';

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;
const TTL_CATALOG_SEC = 900; // 15 minutes
const TTL_BROWSE_SEC = 300; // 5 minutes
const TTL_STREAM_SEC = 240; // 4 minutes (strictly below provider expiry)

@Injectable()
export class AudioService implements OnModuleInit {
  private readonly logger = new Logger(AudioService.name);
  private readonly githubBaseUrl =
    'https://cdn.jsdelivr.net/gh/rozariopersonal/Christian-Tube-Releases@main';
  private isSyncing = false;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cache?: CacheService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  private get cursorSecret(): string {
    return (
      this.configService?.get<string>('AUDIO_CURSOR_SECRET') ||
      this.configService?.get<string>('JWT_SECRET') ||
      process.env.AUDIO_CURSOR_SECRET ||
      'christian-tube-audio-cursor-secret'
    );
  }

  private async cached<T>(
    key: string,
    ttlSec: number,
    loader: () => Promise<T>,
  ): Promise<T> {
    if (this.cache) {
      return this.cache.getOrSet('audio', key, ttlSec, loader);
    }
    return loader();
  }

  private hashParams(params: Record<string, unknown>): string {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(params).sort()) {
      if (params[k] !== undefined) sorted[k] = params[k];
    }
    return createHash('sha256')
      .update(JSON.stringify(sorted))
      .digest('hex')
      .slice(0, 24);
  }

  private clampLimit(limit?: number, fallback = DEFAULT_LIMIT): number {
    if (!limit || !Number.isFinite(limit)) return fallback;
    return Math.max(1, Math.min(Math.floor(limit), MAX_LIMIT));
  }

  /**
   * Self-heal: when the audio tables are empty on boot, pull the catalog once
   * from the releases repository so the DB-first read path always has data.
   */
  async onModuleInit() {
    try {
      const count = await this.prisma.audioSeries.count();
      if (count === 0) {
        this.logger.log(
          'Audio catalog database is empty; triggering initial sync...',
        );
        this.syncCatalogFromGitHub().catch((err) => {
          this.logger.error(`Initial audio catalog sync failed: ${err.message}`);
        });
      } else {
        this.logger.log(
          `Audio catalog database already populated (${count} series).`,
        );
      }
    } catch (e: any) {
      this.logger.warn(`Could not verify audio catalog on boot: ${e.message}`);
    }
  }

  // ===========================================================================
  // DTO Mappers (Strictly ZERO speaker fields)
  // ===========================================================================

  private mapSeriesDto(row: any): AudioSeriesDto {
    return {
      id: row.id,
      title: row.title,
      description: row.description ?? null,
      coverUrl: row.coverUrl ?? null,
      trackCount: row.trackCount ?? 0,
      category: row.category ?? null,
      language: row.language ?? null,
      collectionType: row.collectionType ?? 'series',
      contentKinds: Array.isArray(row.contentKinds) ? row.contentKinds : [],
      languages: Array.isArray(row.languages) ? row.languages : [],
      topics: Array.isArray(row.topics) ? row.topics : [],
      latestPublishedAt: row.latestPublishedAt
        ? new Date(row.latestPublishedAt).toISOString()
        : null,
      channelId: row.channelId ?? null,
      channelName: row.channel?.name ?? row.channelName ?? null,
      channelThumbnail: row.channel?.thumbnail ?? row.channelThumbnail ?? null,
    };
  }

  private mapTrackDto(track: any, seriesOverride?: any): AudioTrackDto {
    const series = seriesOverride ?? track.series;
    const scriptureReferences = normalizeScriptureReferences({
      scriptureReferences: track.scriptureReferences,
      scriptureBook: track.scriptureBook,
      scriptureChapter: track.scriptureChapter,
      scriptureVerse: track.scriptureVerse,
    });
    return {
      id: track.id,
      seriesId: track.seriesId,
      seriesTitle: series?.title ?? track.seriesTitle ?? '',
      title: track.title,
      sequence: track.sequence ?? 0,
      durationSeconds: track.durationSeconds ?? 0,
      audioUrl: track.audioUrl,
      streamUrl: track.streamUrl ?? null,
      fallbackUrl: track.fallbackUrl ?? null,
      coverUrl: track.ifCoverUrl ?? track.coverUrl ?? series?.coverUrl ?? null,
      ifCoverUrl: track.ifCoverUrl ?? null,
      thumbnailUrl: track.thumbnailUrl ?? null,
      youtubeVideoId: track.youtubeVideoId ?? null,
      publishedAt: track.publishedAt
        ? new Date(track.publishedAt).toISOString()
        : null,
      contentKind: track.contentKind ?? 'other',
      teachingSubtype: track.teachingSubtype ?? null,
      languages: Array.isArray(track.languages) ? track.languages : [],
      topics: Array.isArray(track.topics) ? track.topics : [],
      scriptureBook: track.scriptureBook ?? null,
      scriptureChapter: track.scriptureChapter ?? null,
      scriptureVerse: track.scriptureVerse ?? null,
      scriptureReferences,
      downloadAllowed: track.downloadAllowed ?? true,
      seekable: track.seekable ?? true,
      alignmentOffsetSeconds:
        typeof track.alignmentOffsetSeconds === 'number'
          ? track.alignmentOffsetSeconds
          : null,
      channelId: series?.channelId ?? track.channelId ?? null,
      channelName: series?.channel?.name ?? track.channelName ?? null,
      channelThumbnail:
        series?.channel?.thumbnail ?? track.channelThumbnail ?? null,
    };
  }

  private async getCatalogRevision(): Promise<string> {
    return this.cached('revision', 60, async () => {
      try {
        if (typeof this.prisma.audioSeries.aggregate === 'function') {
          const agg = await this.prisma.audioSeries.aggregate({
            _count: { id: true },
            _max: { updatedAt: true },
          });
          const count = agg?._count?.id ?? 0;
          const ts = agg?._max?.updatedAt
            ? new Date(agg._max.updatedAt).getTime()
            : 0;
          return `${count}-${ts}`;
        }
      } catch {
        // Fallback for unit-test mocks without aggregate
      }
      return '1';
    });
  }

  // ===========================================================================
  // Sync Pipeline (Metadata-Hash Delta Sync, Zero Speaker)
  // ===========================================================================

  async syncCatalogFromGitHub() {
    if (this.isSyncing) {
      this.logger.warn('Sync is already in progress. Skipping...');
      throw new Error('Sync already in progress');
    }
    this.isSyncing = true;
    this.logger.log('Starting sync of Audio Catalog from GitHub...');

    try {
      let revision = 'latest';
      try {
        const manifestRes = await fetch(`${this.githubBaseUrl}/manifest.json`);
        if (manifestRes.ok) {
          const manifest = await manifestRes.json();
          revision = manifest.revision || 'latest';
          this.logger.log(`Using dataset revision: ${revision}`);
        }
      } catch (err: any) {
        this.logger.warn(`Failed to fetch manifest.json: ${err.message}`);
      }

      const catalogRes = await fetch(
        `${this.githubBaseUrl}/audio/catalog.json?rv=${revision}`,
      );
      if (!catalogRes.ok) {
        throw new Error(
          `Failed to fetch catalog.json: ${catalogRes.statusText}`,
        );
      }

      const catalog: any[] = await catalogRes.json();
      this.logger.log(`Fetched ${catalog.length} series from catalog.json.`);

      const channels = await this.prisma.channel.findMany({
        select: { id: true, name: true, thumbnail: true },
      });
      const channelBySlug = new Map<
        string,
        { id: string; thumbnail: string | null }
      >();
      const channelByName = new Map<
        string,
        { id: string; thumbnail: string | null }
      >();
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

      let updatedCount = 0;
      let skippedCount = 0;

      for (const seriesData of catalog) {
        const existingSeries = await this.prisma.audioSeries.findUnique({
          where: { id: seriesData.id },
        });
        const catalogCount = seriesData.trackCount || 0;
        const channel = this.resolveChannel(
          channelBySlug,
          channelByName,
          seriesData,
        );
        const channelId = seriesData.channelId ?? channel?.id ?? null;

        const defaultContentKind = mapLegacyCategoryToContentKind(
          seriesData.category,
          seriesData.contentKind,
        );
        const collectionType = mapLegacyCategoryToCollectionType(
          seriesData.category,
          seriesData.collectionType,
        );
        const seriesLanguages = normalizeLanguages(
          seriesData.languages,
          seriesData.language,
        );
        const seriesTopics = normalizeTopics(
          seriesData.topics,
          seriesData.category,
        );

        // Fast-path skip when catalog.json carries an authoritative metadataHash
        // that matches the stored DB hash and trackCount.
        if (
          existingSeries &&
          seriesData.metadataHash &&
          existingSeries.metadataHash === seriesData.metadataHash &&
          existingSeries.trackCount === catalogCount
        ) {
          skippedCount++;
          continue;
        }

        // Legacy fast-path skip: if catalog.json has NO metadataHash, and DB
        // already has a metadataHash, same trackCount, and unchanged series-level
        // metadata fields, check if we need to fetch series JSON.
        const seriesMetaChanged =
          !existingSeries ||
          !existingSeries.metadataHash ||
          existingSeries.trackCount !== catalogCount ||
          existingSeries.title !== seriesData.title ||
          (existingSeries.description ?? null) !==
            (seriesData.description ?? null) ||
          (existingSeries.category ?? null) !== (seriesData.category ?? null) ||
          (existingSeries.coverUrl ?? null) !== (seriesData.coverUrl ?? null) ||
          (existingSeries.channelId ?? null) !== channelId;

        if (!seriesMetaChanged && !seriesData.metadataHash) {
          // Still check series JSON only if we didn't have a catalog hash?
          // To ensure track-level edits are detected even when trackCount is
          // unchanged, fetch series JSON and compare full SHA-256 metadataHash.
          const synced = await this.syncSeriesWithHashCheck(
            seriesData,
            existingSeries,
            {
              channelId,
              defaultContentKind,
              collectionType,
              seriesLanguages,
              seriesTopics,
              revision,
            },
          );
          if (synced) updatedCount++;
          else skippedCount++;
          continue;
        }

        const synced = await this.syncSeriesWithHashCheck(
          seriesData,
          existingSeries,
          {
            channelId,
            defaultContentKind,
            collectionType,
            seriesLanguages,
            seriesTopics,
            revision,
          },
        );
        if (synced) updatedCount++;
        else skippedCount++;
      }

      this.logger.log(
        `Audio catalog sync completed: ${updatedCount} updated, ${skippedCount} unchanged.`,
      );
      await this.backfillSeriesRecency(revision);
      await this.cache?.invalidate('audio');
      return {
        success: true,
        count: catalog.length,
        updated: updatedCount,
        skipped: skippedCount,
      };
    } catch (error: any) {
      this.logger.error(`Error syncing audio catalog: ${error.message}`);
      throw error;
    } finally {
      this.isSyncing = false;
    }
  }

  private async syncSeriesWithHashCheck(
    seriesData: any,
    existingSeries: any,
    ctx: {
      channelId: string | null;
      defaultContentKind: string;
      collectionType: string;
      seriesLanguages: string[];
      seriesTopics: string[];
      revision: string;
    },
  ): Promise<boolean> {
    const seriesId = seriesData.id;
    let tracks: any[] | null = null;

    try {
      const seriesRes = await fetch(
        `${this.githubBaseUrl}/audio/series/${seriesId}.json?rv=${ctx.revision}`,
      );
      if (seriesRes.ok) {
        const seriesJson: any = await seriesRes.json();
        tracks = Array.isArray(seriesJson.tracks) ? seriesJson.tracks : [];
      } else {
        this.logger.warn(`Failed to fetch series JSON for ${seriesId}`);
      }
    } catch (err: any) {
      this.logger.warn(
        `Error fetching series JSON for ${seriesId}: ${err.message}`,
      );
    }

    const resolvedTracks = tracks ?? [];
    const normalizedTracks: Array<{
      canonical: CanonicalTrackHashInput;
      metadataHash: string;
      publishedAtDate: Date | undefined;
    }> = resolvedTracks.map((track, idx) => {
      const sequence =
        typeof track.sequence === 'number' && track.sequence > 0
          ? track.sequence
          : idx + 1;
      const contentKind = mapLegacyCategoryToContentKind(
        seriesData.category,
        track.contentKind,
      );
      const languages = normalizeLanguages(
        track.languages ?? track.language,
        seriesData.language,
      );
      const topics = normalizeTopics(
        track.topics,
        ctx.seriesTopics.length > 0 ? undefined : seriesData.category,
      );
      const effectiveTopics = topics.length > 0 ? topics : ctx.seriesTopics;
      const scriptureReferences = normalizeScriptureReferences(track);
      const publishedAtDate = track.publishedAt
        ? new Date(track.publishedAt)
        : undefined;
      const publishedAtIso =
        publishedAtDate && !Number.isNaN(publishedAtDate.getTime())
          ? publishedAtDate.toISOString()
          : null;

      const canonical: CanonicalTrackHashInput = {
        id: track.id,
        title: track.title ?? '',
        sequence,
        durationSeconds: track.durationSeconds || 0,
        audioUrl: track.audioUrl ?? '',
        streamUrl: track.streamUrl ?? null,
        fallbackUrl: track.fallbackUrl ?? null,
        ifCoverUrl: track.ifCoverUrl ?? null,
        thumbnailUrl: track.thumbnailUrl ?? null,
        youtubeVideoId: track.youtubeVideoId ?? null,
        publishedAt: publishedAtIso,
        contentKind,
        teachingSubtype: track.teachingSubtype ?? null,
        languages,
        topics: effectiveTopics,
        scriptureBook: track.scriptureBook ?? null,
        scriptureChapter:
          typeof track.scriptureChapter === 'number'
            ? track.scriptureChapter
            : null,
        scriptureVerse:
          typeof track.scriptureVerse === 'number'
            ? track.scriptureVerse
            : null,
        scriptureReferences,
        downloadAllowed: track.downloadAllowed ?? true,
        seekable: track.seekable ?? true,
        alignmentOffsetSeconds:
          typeof track.alignmentOffsetSeconds === 'number'
            ? track.alignmentOffsetSeconds
            : null,
      };

      return {
        canonical,
        metadataHash: computeTrackMetadataHash(canonical),
        publishedAtDate:
          publishedAtDate && !Number.isNaN(publishedAtDate.getTime())
            ? publishedAtDate
            : undefined,
      };
    });

    const contentKindsSet = new Set<string>();
    const allLanguagesSet = new Set<string>(ctx.seriesLanguages);
    const allTopicsSet = new Set<string>(ctx.seriesTopics);
    for (const t of normalizedTracks) {
      contentKindsSet.add(t.canonical.contentKind);
      for (const l of t.canonical.languages) {
        if (l !== 'und') allLanguagesSet.add(l);
      }
      for (const top of t.canonical.topics) {
        allTopicsSet.add(top);
      }
    }
    if (contentKindsSet.size === 0) {
      contentKindsSet.add(ctx.defaultContentKind);
    }
    const contentKinds = Array.from(contentKindsSet).sort();
    const languages =
      allLanguagesSet.size > 1 && allLanguagesSet.has('und')
        ? Array.from(allLanguagesSet)
            .filter((l) => l !== 'und')
            .sort()
        : Array.from(allLanguagesSet).sort();
    const topics = Array.from(allTopicsSet).sort();

    const seriesCanonical: CanonicalSeriesHashInput = {
      id: seriesId,
      title: seriesData.title ?? '',
      description: seriesData.description ?? null,
      category: seriesData.category ?? null,
      language: seriesData.language ?? null,
      coverUrl: seriesData.coverUrl ?? null,
      channelId: ctx.channelId,
      collectionType: ctx.collectionType,
      contentKinds,
      languages,
      topics,
    };

    const computedHash =
      seriesData.metadataHash ??
      computeSeriesMetadataHash(
        seriesCanonical,
        normalizedTracks.map((t) => t.canonical),
      );

    const effectiveTrackCount =
      tracks !== null ? normalizedTracks.length : seriesData.trackCount || 0;

    if (
      existingSeries &&
      existingSeries.metadataHash === computedHash &&
      existingSeries.trackCount === effectiveTrackCount
    ) {
      return false;
    }

    const latestTsFromTracks = normalizedTracks.reduce<number>(
      (acc, t) =>
        t.publishedAtDate ? Math.max(acc, t.publishedAtDate.getTime()) : acc,
      0,
    );
    const catalogLatestTs = seriesData.latestPublishedAt
      ? new Date(seriesData.latestPublishedAt).getTime()
      : 0;
    const latestTs = Math.max(latestTsFromTracks, catalogLatestTs || 0);
    const latestPublishedAt = latestTs > 0 ? new Date(latestTs) : null;

    await this.prisma.audioSeries.upsert({
      where: { id: seriesId },
      create: {
        id: seriesId,
        title: seriesData.title,
        description: seriesData.description ?? null,
        category: seriesData.category ?? null,
        language: seriesData.language ?? null,
        coverUrl: seriesData.coverUrl ?? null,
        channelId: ctx.channelId,
        collectionType: ctx.collectionType,
        contentKinds,
        languages,
        topics,
        metadataHash: computedHash,
        trackCount: effectiveTrackCount,
        latestPublishedAt,
      },
      update: {
        title: seriesData.title,
        description: seriesData.description ?? null,
        category: seriesData.category ?? null,
        language: seriesData.language ?? null,
        coverUrl: seriesData.coverUrl ?? null,
        channelId: ctx.channelId,
        collectionType: ctx.collectionType,
        contentKinds,
        languages,
        topics,
        metadataHash: computedHash,
        trackCount: effectiveTrackCount,
        latestPublishedAt: latestPublishedAt ?? undefined,
        updatedAt: new Date(),
      },
    });

    if (tracks !== null) {
      const deleteTracks = this.prisma.audioTrack.deleteMany({
        where: { seriesId },
      });
      await this.prisma.$transaction([
        deleteTracks,
        ...(normalizedTracks.length > 0
          ? [
              this.prisma.audioTrack.createMany({
                data: normalizedTracks.map(({ canonical, metadataHash, publishedAtDate }) => ({
                  id: canonical.id,
                  seriesId,
                  title: canonical.title,
                  sequence: canonical.sequence,
                  durationSeconds: canonical.durationSeconds,
                  audioUrl: canonical.audioUrl,
                  streamUrl: canonical.streamUrl ?? undefined,
                  fallbackUrl: canonical.fallbackUrl ?? undefined,
                  ifCoverUrl: canonical.ifCoverUrl ?? undefined,
                  thumbnailUrl: canonical.thumbnailUrl ?? undefined,
                  youtubeVideoId: canonical.youtubeVideoId ?? undefined,
                  publishedAt: publishedAtDate,
                  contentKind: canonical.contentKind,
                  teachingSubtype: canonical.teachingSubtype ?? undefined,
                  languages: canonical.languages,
                  topics: canonical.topics,
                  scriptureBook: canonical.scriptureBook ?? undefined,
                  scriptureChapter: canonical.scriptureChapter ?? undefined,
                  scriptureVerse: canonical.scriptureVerse ?? undefined,
                  scriptureReferences:
                    canonical.scriptureReferences.length > 0
                      ? (canonical.scriptureReferences as unknown as Prisma.InputJsonValue)
                      : Prisma.JsonNull,
                  downloadAllowed: canonical.downloadAllowed,
                  seekable: canonical.seekable,
                  alignmentOffsetSeconds:
                    canonical.alignmentOffsetSeconds ?? undefined,
                  metadataHash,
                  updatedAt: new Date(),
                })),
              }),
            ]
          : []),
      ]);
      this.logger.log(
        `Replaced ${normalizedTracks.length} tracks for series ${seriesId} (hash=${computedHash.slice(0, 8)})`,
      );
    }

    return true;
  }

  private resolveChannel(
    channelBySlug: Map<string, { id: string; thumbnail: string | null }>,
    channelByName: Map<string, { id: string; thumbnail: string | null }>,
    seriesData: any,
  ): { id: string; thumbnail: string | null } | null {
    const byExactName = channelByName.get(
      String(seriesData.title || '').toLowerCase(),
    );
    if (byExactName) return byExactName;

    const slug = this.slugify(seriesData.title);
    if (slug && channelBySlug.has(slug)) return channelBySlug.get(slug)!;

    const idSlug = this.slugify(seriesData.id);
    if (idSlug && channelBySlug.has(idSlug)) return channelBySlug.get(idSlug)!;

    return null;
  }

  private slugify(value: string): string {
    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  private async backfillSeriesRecency(revision: string = 'latest') {
    const stale =
      (await this.prisma.audioSeries.findMany({
        where: { latestPublishedAt: null },
        select: { id: true },
      })) ?? [];
    if (stale.length === 0) return;

    this.logger.log(`Backfilling recency for ${stale.length} series...`);
    for (const { id } of stale) {
      try {
        const res = await fetch(
          `${this.githubBaseUrl}/audio/series/${id}.json?rv=${revision}`,
        );
        if (!res.ok) continue;
        const seriesJson: any = await res.json();
        const tracks: any[] = seriesJson.tracks || [];
        const latestTs = tracks.reduce<number>(
          (acc, t) =>
            t.publishedAt
              ? Math.max(acc, new Date(t.publishedAt).getTime())
              : acc,
          0,
        );
        if (latestTs > 0) {
          await this.prisma.audioSeries.update({
            where: { id },
            data: { latestPublishedAt: new Date(latestTs) },
          });
        }
      } catch (error: any) {
        this.logger.warn(
          `Recency backfill failed for series ${id}: ${error.message}`,
        );
      }
    }
  }

  // ===========================================================================
  // Catalog
  // ===========================================================================

  /**
   * DB-first catalog read: capabilities, revision, scopes, DB-aggregated
   * topics & books, editorial shelves, bounded quickPicks & recentSeries.
   * Zero full-table in-memory loads.
   */
  async getCatalog(): Promise<AudioCatalog> {
    return this.cached('catalog', TTL_CATALOG_SEC, async () => {
      const now = new Date();
      const [
        revision,
        allCount,
        sermonCount,
        bibleTeachingCount,
        songCount,
        channelCount,
        topics,
        books,
        shelves,
        quickPickRows,
        recentSeriesRows,
      ] = await Promise.all([
        this.getCatalogRevision(),
        this.prisma.audioSeries.count(),
        this.prisma.audioSeries.count({
          where: { contentKinds: { has: 'sermon' } },
        }),
        this.prisma.audioSeries.count({
          where: { contentKinds: { has: 'bibleTeaching' } },
        }),
        this.prisma.audioSeries.count({
          where: { contentKinds: { has: 'song' } },
        }),
        this.prisma.audioSeries.count({
          where: { channelId: { not: null } },
        }),
        this.aggregateTopics(),
        this.aggregateBooks(),
        this.loadActiveShelves(now),
        this.prisma.audioTrack.findMany({
          take: 16,
          orderBy: [
            { publishedAt: 'desc' },
            { updatedAt: 'desc' },
            { id: 'asc' },
          ],
          include: {
            series: {
              include: {
                channel: { select: { name: true, thumbnail: true } },
              },
            },
          },
        }),
        this.prisma.audioSeries.findMany({
          take: 20,
          orderBy: [
            { latestPublishedAt: 'desc' },
            { updatedAt: 'desc' },
            { id: 'asc' },
          ],
          include: {
            channel: { select: { name: true, thumbnail: true } },
          },
        }),
      ]);

      const scopes: AudioFacetCount[] = [
        { id: 'all', label: 'All', count: allCount },
        { id: 'following', label: 'Following', count: 0 },
        { id: 'sermon', label: 'Sermons', count: sermonCount },
        { id: 'bibleTeaching', label: 'Teaching', count: bibleTeachingCount },
        { id: 'song', label: 'Songs', count: songCount },
        { id: 'channel', label: 'Channels', count: channelCount },
      ];

      const recentSeries = (recentSeriesRows ?? []).map((s) =>
        this.mapSeriesDto(s),
      );

      return {
        capabilities: AUDIO_CAPABILITIES,
        revision,
        scopes,
        topics,
        books,
        shelves,
        quickPicks: (quickPickRows ?? []).map((t) => this.mapTrackDto(t)),
        recentSeries,
        series: recentSeries,
      };
    });
  }

  private async aggregateTopics(): Promise<AudioFacetCount[]> {
    try {
      const rows = await this.prisma.$queryRaw<
        Array<{ id: string; count: number }>
      >(Prisma.sql`
        SELECT topic AS id, COUNT(*)::int AS count
        FROM (SELECT unnest(topics) AS topic FROM "AudioTrack") t
        WHERE topic IS NOT NULL AND topic <> ''
        GROUP BY topic
        ORDER BY count DESC, topic ASC
        LIMIT 50
      `);
      return (rows ?? []).map((r) => ({
        id: r.id,
        label: humanizeTopicLabel(r.id),
        count: Number(r.count) || 0,
      }));
    } catch {
      return [];
    }
  }

  private async aggregateBooks(): Promise<AudioBookFacetCount[]> {
    try {
      if (typeof this.prisma.audioTrack.groupBy !== 'function') {
        return [];
      }
      const grouped = await this.prisma.audioTrack.groupBy({
        by: ['scriptureBook'],
        where: { scriptureBook: { not: null } },
        _count: { id: true },
      });

      const byBookId = new Map<number, AudioBookFacetCount>();
      for (const row of grouped ?? []) {
        const book = resolveBibleBook(row.scriptureBook);
        if (!book) continue;
        const count = row._count?.id ?? 0;
        const existing = byBookId.get(book.bookId);
        if (existing) {
          existing.count += count;
        } else {
          byBookId.set(book.bookId, {
            bookId: book.bookId,
            code: book.code,
            name: book.name,
            testament: book.testament,
            count,
          });
        }
      }

      return Array.from(byBookId.values()).sort((a, b) => a.bookId - b.bookId);
    } catch {
      return [];
    }
  }

  private async loadActiveShelves(now: Date): Promise<AudioShelfDto[]> {
    if (!this.prisma.audioEditorialCollection?.findMany) {
      return [];
    }
    const collections = await this.prisma.audioEditorialCollection.findMany({
      where: {
        isActive: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
        ],
      },
      orderBy: [{ rank: 'asc' }, { id: 'asc' }],
      take: 12,
    });

    const shelves: AudioShelfDto[] = [];
    for (const col of collections ?? []) {
      const previewIds = (col.memberIds ?? []).slice(0, 10);
      const items = await this.resolveCollectionMembers(
        col.memberEntityType,
        previewIds,
      );
      shelves.push({
        id: col.id,
        title: col.title,
        description: col.description ?? null,
        artwork: col.artwork ?? null,
        memberEntityType: col.memberEntityType,
        scopes: col.scopes ?? [],
        languages: col.languages ?? [],
        rank: col.rank ?? 0,
        revision: col.revision ?? '1',
        totalItems: (col.memberIds ?? []).length,
        items,
      });
    }
    return shelves;
  }

  private async resolveCollectionMembers(
    memberEntityType: string,
    memberIds: string[],
  ): Promise<Array<AudioSeriesDto | AudioTrackDto>> {
    if (memberIds.length === 0) return [];
    if (memberEntityType === 'track') {
      const tracks = await this.prisma.audioTrack.findMany({
        where: { id: { in: memberIds } },
        include: {
          series: {
            include: { channel: { select: { name: true, thumbnail: true } } },
          },
        },
      });
      const byId = new Map(tracks.map((t) => [t.id, this.mapTrackDto(t)]));
      return memberIds
        .map((id) => byId.get(id))
        .filter((x): x is AudioTrackDto => Boolean(x));
    }

    const seriesRows = await this.prisma.audioSeries.findMany({
      where: { id: { in: memberIds } },
      include: { channel: { select: { name: true, thumbnail: true } } },
    });
    const byId = new Map(seriesRows.map((s) => [s.id, this.mapSeriesDto(s)]));
    return memberIds
      .map((id) => byId.get(id))
      .filter((x): x is AudioSeriesDto => Boolean(x));
  }

  // ===========================================================================
  // Browse (DB-level filtering & stateless HMAC cursor pagination)
  // ===========================================================================

  async browse(
    params: AudioBrowseParams,
  ): Promise<AudioPaginatedResponse<AudioSeriesDto | AudioTrackDto>> {
    const scope = (params.scope || 'all').trim();
    const entityType = params.entityType === 'track' ? 'track' : 'series';
    const languages = (params.languages ?? [])
      .map((l) => normalizeLanguageCode(l))
      .filter((l): l is string => Boolean(l))
      .sort();
    const topics = (params.topics ?? [])
      .map((t) => slugifyTopic(t))
      .filter(Boolean)
      .sort();
    const channelIds = (params.channelIds ?? [])
      .map((c) => c.trim())
      .filter(Boolean)
      .sort();
    const book = params.bookId ? resolveBibleBook(params.bookId) : null;
    const sort = (params.sort || 'recent').trim();
    const limit = this.clampLimit(params.limit, DEFAULT_LIMIT);

    const revision = await this.getCatalogRevision();
    const fp = buildRequestFingerprint('browse', {
      revision,
      scope,
      entityType,
      languages,
      topics,
      bookId: book?.bookId ?? null,
      channelIds,
      sort,
      limit,
    });

    const offset = params.cursor
      ? decodeAudioCursor(params.cursor, fp, this.cursorSecret).offset
      : 0;

    // Following scope with zero followed channel IDs returns empty immediately.
    if (scope === 'following' && channelIds.length === 0) {
      return {
        revision,
        items: [],
        total: 0,
        nextCursor: null,
        isComplete: true,
      };
    }

    const cacheKey = `browse:${this.hashParams({
      revision,
      scope,
      entityType,
      languages,
      topics,
      bookId: book?.bookId ?? null,
      channelIds,
      sort,
      limit,
      offset,
    })}`;

    return this.cached(cacheKey, TTL_BROWSE_SEC, async () => {
      if (entityType === 'track') {
        const where: Prisma.AudioTrackWhereInput = {};
        if (
          scope === 'sermon' ||
          scope === 'bibleTeaching' ||
          scope === 'song'
        ) {
          where.contentKind = scope;
        } else if (scope === 'channel') {
          where.series = { channelId: { not: null } };
        }
        if (channelIds.length > 0) {
          where.series = { channelId: { in: channelIds } };
        }
        if (languages.length > 0) {
          where.languages = { hasSome: languages };
        }
        if (topics.length > 0) {
          where.topics = { hasSome: topics };
        }
        if (book) {
          where.scriptureBook = { in: getBibleBookMatchTokens(book) };
        }

        const orderBy = this.buildTrackOrderBy(sort);
        const [rows, total] = await Promise.all([
          this.prisma.audioTrack.findMany({
            where,
            orderBy,
            skip: offset,
            take: limit + 1,
            include: {
              series: {
                include: {
                  channel: { select: { name: true, thumbnail: true } },
                },
              },
            },
          }),
          this.prisma.audioTrack.count({ where }),
        ]);

        const hasMore = rows.length > limit;
        const pageItems = rows.slice(0, limit).map((t) => this.mapTrackDto(t));
        const nextCursor = hasMore
          ? encodeAudioCursor({ offset: offset + limit, fp }, this.cursorSecret)
          : null;

        return {
          revision,
          items: pageItems,
          total,
          nextCursor,
          isComplete: !hasMore,
        };
      }

      // Series browse
      const where: Prisma.AudioSeriesWhereInput = {};
      if (scope === 'sermon' || scope === 'bibleTeaching' || scope === 'song') {
        where.contentKinds = { has: scope };
      } else if (scope === 'channel') {
        where.channelId = { not: null };
      }
      if (channelIds.length > 0) {
        where.channelId = { in: channelIds };
      }
      if (languages.length > 0) {
        where.languages = { hasSome: languages };
      }
      if (topics.length > 0) {
        where.topics = { hasSome: topics };
      }
      if (book) {
        where.tracks = {
          some: { scriptureBook: { in: getBibleBookMatchTokens(book) } },
        };
      }

      const orderBy = this.buildSeriesOrderBy(sort);
      const [rows, total] = await Promise.all([
        this.prisma.audioSeries.findMany({
          where,
          orderBy,
          skip: offset,
          take: limit + 1,
          include: {
            channel: { select: { name: true, thumbnail: true } },
          },
        }),
        this.prisma.audioSeries.count({ where }),
      ]);

      const hasMore = rows.length > limit;
      const pageItems = rows.slice(0, limit).map((s) => this.mapSeriesDto(s));
      const nextCursor = hasMore
        ? encodeAudioCursor({ offset: offset + limit, fp }, this.cursorSecret)
        : null;

      return {
        revision,
        items: pageItems,
        total,
        nextCursor,
        isComplete: !hasMore,
      };
    });
  }

  private buildSeriesOrderBy(
    sort: string,
  ): Prisma.AudioSeriesOrderByWithRelationInput[] {
    switch (sort) {
      case 'oldest':
        return [{ latestPublishedAt: 'asc' }, { id: 'asc' }];
      case 'title':
        return [{ title: 'asc' }, { id: 'asc' }];
      case 'tracks':
        return [{ trackCount: 'desc' }, { id: 'asc' }];
      case 'recent':
      default:
        return [
          { latestPublishedAt: 'desc' },
          { updatedAt: 'desc' },
          { id: 'asc' },
        ];
    }
  }

  private buildTrackOrderBy(
    sort: string,
  ): Prisma.AudioTrackOrderByWithRelationInput[] {
    switch (sort) {
      case 'oldest':
        return [{ publishedAt: 'asc' }, { sequence: 'asc' }, { id: 'asc' }];
      case 'title':
        return [{ title: 'asc' }, { id: 'asc' }];
      case 'newest':
      case 'recent':
      default:
        return [{ publishedAt: 'desc' }, { updatedAt: 'desc' }, { id: 'asc' }];
    }
  }

  // ===========================================================================
  // Series & Track Detail
  // ===========================================================================

  /**
   * DB-first series read. Tracks are explicitly ordered by
   * `sequence ASC, publishedAt ASC, id ASC`. Zero speaker fields.
   */
  async getSeries(id: string): Promise<AudioSeriesDetailDto | null> {
    return this.cached(`series:${id}`, TTL_CATALOG_SEC, async () => {
      const series = await this.prisma.audioSeries.findUnique({
        where: { id },
        include: {
          tracks: {
            orderBy: [
              { sequence: 'asc' },
              { publishedAt: 'asc' },
              { id: 'asc' },
            ],
          },
          channel: { select: { name: true, thumbnail: true } },
        },
      });
      if (!series) return null;

      const base = this.mapSeriesDto(series);
      return {
        ...base,
        tracks: (series.tracks ?? []).map((track) =>
          this.mapTrackDto(track, series),
        ),
      };
    });
  }

  /**
   * Track detail + series metadata + bounded related tracks & series.
   */
  async getTrackDetail(id: string) {
    return this.cached(`track:${id}`, TTL_CATALOG_SEC, async () => {
      const track = await this.prisma.audioTrack.findUnique({
        where: { id },
        include: {
          series: {
            include: {
              channel: { select: { name: true, thumbnail: true } },
            },
          },
        },
      });
      if (!track) return null;

      const [relatedTrackRows, relatedSeriesRows] = await Promise.all([
        this.prisma.audioTrack.findMany({
          where: {
            id: { not: track.id },
            OR: [
              { seriesId: track.seriesId },
              ...(track.contentKind ? [{ contentKind: track.contentKind }] : []),
            ],
          },
          orderBy: [
            { sequence: 'asc' },
            { publishedAt: 'desc' },
            { id: 'asc' },
          ],
          take: 10,
          include: {
            series: {
              include: {
                channel: { select: { name: true, thumbnail: true } },
              },
            },
          },
        }),
        this.prisma.audioSeries.findMany({
          where: {
            id: { not: track.seriesId },
            OR: [
              ...(track.series?.channelId
                ? [{ channelId: track.series.channelId }]
                : []),
              ...(track.contentKind
                ? [{ contentKinds: { has: track.contentKind } }]
                : []),
            ],
          },
          orderBy: [{ latestPublishedAt: 'desc' }, { id: 'asc' }],
          take: 6,
          include: {
            channel: { select: { name: true, thumbnail: true } },
          },
        }),
      ]);

      return {
        track: this.mapTrackDto(track),
        series: track.series ? this.mapSeriesDto(track.series) : null,
        relatedTracks: (relatedTrackRows ?? []).map((t) => this.mapTrackDto(t)),
        relatedSeries: (relatedSeriesRows ?? []).map((s) =>
          this.mapSeriesDto(s),
        ),
      };
    });
  }

  // ===========================================================================
  // Channels Audio & Paginated Channel Tracks
  // ===========================================================================

  async getChannelAudio(channelId: string) {
    return this.cached(`channel:${channelId}`, TTL_CATALOG_SEC, async () => {
      const channel = await this.prisma.channel.findUnique({
        where: { id: channelId },
        select: {
          id: true,
          name: true,
          description: true,
          thumbnail: true,
          category: true,
          language: true,
        },
      });
      if (!channel) return null;

      const [seriesRows, seriesCount, trackCount] = await Promise.all([
        this.prisma.audioSeries.findMany({
          where: { channelId },
          orderBy: [
            { latestPublishedAt: 'desc' },
            { updatedAt: 'desc' },
            { id: 'asc' },
          ],
          take: 50,
          include: { channel: { select: { name: true, thumbnail: true } } },
        }),
        this.prisma.audioSeries.count({ where: { channelId } }),
        this.prisma.audioTrack.count({ where: { series: { channelId } } }),
      ]);

      return {
        channel: {
          ...channel,
          seriesCount,
          trackCount,
        },
        series: (seriesRows ?? []).map((s) => this.mapSeriesDto(s)),
      };
    });
  }

  async getChannelTracks(
    channelId: string,
    opts: {
      languages?: string[];
      sort?: string;
      limit?: number;
      cursor?: string;
    },
  ): Promise<
    (AudioPaginatedResponse<AudioTrackDto> & { channelId: string }) | null
  > {
    const channel = await this.prisma.channel.findUnique({
      where: { id: channelId },
      select: { id: true },
    });
    if (!channel) return null;

    const languages = (opts.languages ?? [])
      .map((l) => normalizeLanguageCode(l))
      .filter((l): l is string => Boolean(l))
      .sort();
    const sort = (opts.sort || 'newest').trim();
    const limit = this.clampLimit(opts.limit, DEFAULT_LIMIT);
    const revision = await this.getCatalogRevision();

    const fp = buildRequestFingerprint('channel-tracks', {
      revision,
      channelId,
      languages,
      sort,
      limit,
    });
    const offset = opts.cursor
      ? decodeAudioCursor(opts.cursor, fp, this.cursorSecret).offset
      : 0;

    const cacheKey = `channel-tracks:${channelId}:${this.hashParams({
      revision,
      languages,
      sort,
      limit,
      offset,
    })}`;

    return this.cached(cacheKey, TTL_BROWSE_SEC, async () => {
      const where: Prisma.AudioTrackWhereInput = {
        series: { channelId },
        ...(languages.length > 0 ? { languages: { hasSome: languages } } : {}),
      };
      const orderBy = this.buildTrackOrderBy(sort);

      const [rows, total] = await Promise.all([
        this.prisma.audioTrack.findMany({
          where,
          orderBy,
          skip: offset,
          take: limit + 1,
          include: {
            series: {
              include: {
                channel: { select: { name: true, thumbnail: true } },
              },
            },
          },
        }),
        this.prisma.audioTrack.count({ where }),
      ]);

      const hasMore = rows.length > limit;
      const items = rows.slice(0, limit).map((t) => this.mapTrackDto(t));
      const nextCursor = hasMore
        ? encodeAudioCursor({ offset: offset + limit, fp }, this.cursorSecret)
        : null;

      return {
        revision,
        channelId,
        items,
        total,
        nextCursor,
        isComplete: !hasMore,
      };
    });
  }

  // ===========================================================================
  // Editorial Collections & Paginated Items
  // ===========================================================================

  async getCollection(id: string, previewLimit = 20) {
    return this.cached(`collection:${id}`, TTL_CATALOG_SEC, async () => {
      const col = await this.prisma.audioEditorialCollection.findUnique({
        where: { id },
      });
      if (!col || !col.isActive) return null;

      const memberIds = col.memberIds ?? [];
      const items = await this.resolveCollectionMembers(
        col.memberEntityType,
        memberIds.slice(0, this.clampLimit(previewLimit, 20)),
      );

      return {
        collection: {
          id: col.id,
          title: col.title,
          description: col.description ?? null,
          artwork: col.artwork ?? null,
          memberEntityType: col.memberEntityType,
          scopes: col.scopes ?? [],
          languages: col.languages ?? [],
          rank: col.rank ?? 0,
          revision: col.revision ?? '1',
          totalItems: memberIds.length,
        },
        items,
        total: memberIds.length,
      };
    });
  }

  async getCollectionItems(
    id: string,
    opts: { limit?: number; cursor?: string },
  ) {
    const col = await this.prisma.audioEditorialCollection.findUnique({
      where: { id },
    });
    if (!col || !col.isActive) return null;

    const limit = this.clampLimit(opts.limit, DEFAULT_LIMIT);
    const revision = col.revision ?? '1';
    const fp = buildRequestFingerprint('collection-items', {
      id,
      revision,
      limit,
    });
    const offset = opts.cursor
      ? decodeAudioCursor(opts.cursor, fp, this.cursorSecret).offset
      : 0;

    const cacheKey = `collection-items:${id}:${this.hashParams({
      revision,
      limit,
      offset,
    })}`;

    return this.cached(cacheKey, TTL_CATALOG_SEC, async () => {
      const memberIds = col.memberIds ?? [];
      const slice = memberIds.slice(offset, offset + limit);
      const items = await this.resolveCollectionMembers(
        col.memberEntityType,
        slice,
      );
      const hasMore = offset + limit < memberIds.length;
      const nextCursor = hasMore
        ? encodeAudioCursor({ offset: offset + limit, fp }, this.cursorSecret)
        : null;

      return {
        revision,
        collectionId: col.id,
        memberEntityType: col.memberEntityType,
        items,
        total: memberIds.length,
        nextCursor,
        isComplete: !hasMore,
      };
    });
  }

  // ===========================================================================
  // Search (DB-level ILIKE + Scripture Parsing + HMAC Cursors)
  // ===========================================================================

  async search(
    params: AudioSearchParams,
  ): Promise<
    | AudioSearchAllResponse
    | AudioSearchTypedResponse<
        AudioSeriesDto | AudioTrackDto | AudioChannelSummaryDto
      >
  > {
    const clean = String(params.q || '').trim();
    const type = params.type || 'all';
    const scope = (params.scope || 'all').trim();
    const languages = (params.languages ?? [])
      .map((l) => normalizeLanguageCode(l))
      .filter((l): l is string => Boolean(l))
      .sort();
    const topics = (params.topics ?? [])
      .map((t) => slugifyTopic(t))
      .filter(Boolean)
      .sort();
    const bookFilter = params.bookId ? resolveBibleBook(params.bookId) : null;
    const parsedScripture = parseScriptureQuery(clean);
    const limit = this.clampLimit(params.limit, DEFAULT_LIMIT);
    const revision = await this.getCatalogRevision();

    if (!clean && !bookFilter && languages.length === 0 && topics.length === 0) {
      if (type === 'all') {
        return {
          revision,
          type: 'all',
          query: clean,
          parsedScripture: null,
          series: [],
          seriesTotal: 0,
          tracks: [],
          tracksTotal: 0,
          channels: [],
          channelsTotal: 0,
          nextCursor: null,
          isComplete: true,
        };
      }
      return {
        revision,
        type,
        query: clean,
        parsedScripture: null,
        items: [],
        total: 0,
        nextCursor: null,
        isComplete: true,
      };
    }

    const fp = buildRequestFingerprint('search', {
      revision,
      q: clean.toLowerCase(),
      type,
      scope,
      languages,
      topics,
      bookId: bookFilter?.bookId ?? null,
      limit,
    });

    const offset =
      type !== 'all' && params.cursor
        ? decodeAudioCursor(params.cursor, fp, this.cursorSecret).offset
        : 0;

    const cacheKey = `search:${this.hashParams({
      revision,
      q: clean.toLowerCase(),
      type,
      scope,
      languages,
      topics,
      bookId: bookFilter?.bookId ?? null,
      limit,
      offset,
    })}`;

    return this.cached(cacheKey, TTL_BROWSE_SEC, async () => {
      if (type === 'all') {
        const [seriesRes, tracksRes, channelsRes] = await Promise.all([
          this.searchSeriesPage(
            clean,
            parsedScripture,
            { scope, languages, topics, bookFilter },
            0,
            5,
          ),
          this.searchTracksPage(
            clean,
            parsedScripture,
            { scope, languages, topics, bookFilter },
            0,
            5,
          ),
          this.searchChannelsPage(clean, 0, 5),
        ]);

        return {
          revision,
          type: 'all' as const,
          query: clean,
          parsedScripture,
          series: seriesRes.items,
          seriesTotal: seriesRes.total,
          tracks: tracksRes.items,
          tracksTotal: tracksRes.total,
          channels: channelsRes.items,
          channelsTotal: channelsRes.total,
          nextCursor: null,
          isComplete: true as const,
        };
      }

      if (type === 'series') {
        const page = await this.searchSeriesPage(
          clean,
          parsedScripture,
          { scope, languages, topics, bookFilter },
          offset,
          limit,
        );
        const nextCursor = page.hasMore
          ? encodeAudioCursor({ offset: offset + limit, fp }, this.cursorSecret)
          : null;
        return {
          revision,
          type: 'series' as const,
          query: clean,
          parsedScripture,
          items: page.items,
          total: page.total,
          nextCursor,
          isComplete: !page.hasMore,
        };
      }

      if (type === 'track') {
        const page = await this.searchTracksPage(
          clean,
          parsedScripture,
          { scope, languages, topics, bookFilter },
          offset,
          limit,
        );
        const nextCursor = page.hasMore
          ? encodeAudioCursor({ offset: offset + limit, fp }, this.cursorSecret)
          : null;
        return {
          revision,
          type: 'track' as const,
          query: clean,
          parsedScripture,
          items: page.items,
          total: page.total,
          nextCursor,
          isComplete: !page.hasMore,
        };
      }

      // type === 'channel'
      const page = await this.searchChannelsPage(clean, offset, limit);
      const nextCursor = page.hasMore
        ? encodeAudioCursor({ offset: offset + limit, fp }, this.cursorSecret)
        : null;
      return {
        revision,
        type: 'channel' as const,
        query: clean,
        parsedScripture,
        items: page.items,
        total: page.total,
        nextCursor,
        isComplete: !page.hasMore,
      };
    });
  }

  private async searchSeriesPage(
    clean: string,
    parsedScripture: ParsedScriptureQuery | null,
    filters: {
      scope: string;
      languages: string[];
      topics: string[];
      bookFilter: ReturnType<typeof resolveBibleBook>;
    },
    offset: number,
    limit: number,
  ): Promise<{ items: AudioSeriesDto[]; total: number; hasMore: boolean }> {
    const andClauses: Prisma.AudioSeriesWhereInput[] = [];

    if (clean) {
      const textOr: Prisma.AudioSeriesWhereInput[] = [
        { title: { contains: clean, mode: 'insensitive' } },
        { description: { contains: clean, mode: 'insensitive' } },
      ];
      if (parsedScripture) {
        textOr.push({
          tracks: {
            some: {
              scriptureBook: { in: parsedScripture.matchTokens },
              ...(parsedScripture.chapter !== undefined
                ? { scriptureChapter: parsedScripture.chapter }
                : {}),
              ...(parsedScripture.verse !== undefined
                ? { scriptureVerse: parsedScripture.verse }
                : {}),
            },
          },
        });
      }
      andClauses.push({ OR: textOr });
    }

    if (
      filters.scope === 'sermon' ||
      filters.scope === 'bibleTeaching' ||
      filters.scope === 'song'
    ) {
      andClauses.push({ contentKinds: { has: filters.scope } });
    } else if (filters.scope === 'channel') {
      andClauses.push({ channelId: { not: null } });
    }
    if (filters.languages.length > 0) {
      andClauses.push({ languages: { hasSome: filters.languages } });
    }
    if (filters.topics.length > 0) {
      andClauses.push({ topics: { hasSome: filters.topics } });
    }
    if (filters.bookFilter) {
      andClauses.push({
        tracks: {
          some: {
            scriptureBook: { in: getBibleBookMatchTokens(filters.bookFilter) },
          },
        },
      });
    }

    const where: Prisma.AudioSeriesWhereInput =
      andClauses.length > 0 ? { AND: andClauses } : {};

    const [rows, total] = await Promise.all([
      this.prisma.audioSeries.findMany({
        where,
        orderBy: [{ latestPublishedAt: 'desc' }, { title: 'asc' }, { id: 'asc' }],
        skip: offset,
        take: limit + 1,
        include: { channel: { select: { name: true, thumbnail: true } } },
      }),
      this.prisma.audioSeries.count({ where }),
    ]);

    const hasMore = rows.length > limit;
    return {
      items: rows.slice(0, limit).map((s) => this.mapSeriesDto(s)),
      total,
      hasMore,
    };
  }

  private async searchTracksPage(
    clean: string,
    parsedScripture: ParsedScriptureQuery | null,
    filters: {
      scope: string;
      languages: string[];
      topics: string[];
      bookFilter: ReturnType<typeof resolveBibleBook>;
    },
    offset: number,
    limit: number,
  ): Promise<{ items: AudioTrackDto[]; total: number; hasMore: boolean }> {
    const andClauses: Prisma.AudioTrackWhereInput[] = [];

    if (clean) {
      const textOr: Prisma.AudioTrackWhereInput[] = [
        { title: { contains: clean, mode: 'insensitive' } },
      ];
      if (parsedScripture) {
        textOr.push({
          scriptureBook: { in: parsedScripture.matchTokens },
          ...(parsedScripture.chapter !== undefined
            ? { scriptureChapter: parsedScripture.chapter }
            : {}),
          ...(parsedScripture.verse !== undefined
            ? { scriptureVerse: parsedScripture.verse }
            : {}),
        });
      }
      andClauses.push({ OR: textOr });
    }

    if (
      filters.scope === 'sermon' ||
      filters.scope === 'bibleTeaching' ||
      filters.scope === 'song'
    ) {
      andClauses.push({ contentKind: filters.scope });
    } else if (filters.scope === 'channel') {
      andClauses.push({ series: { channelId: { not: null } } });
    }
    if (filters.languages.length > 0) {
      andClauses.push({ languages: { hasSome: filters.languages } });
    }
    if (filters.topics.length > 0) {
      andClauses.push({ topics: { hasSome: filters.topics } });
    }
    if (filters.bookFilter) {
      andClauses.push({
        scriptureBook: { in: getBibleBookMatchTokens(filters.bookFilter) },
      });
    }

    const where: Prisma.AudioTrackWhereInput =
      andClauses.length > 0 ? { AND: andClauses } : {};

    const [rows, total] = await Promise.all([
      this.prisma.audioTrack.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { sequence: 'asc' }, { id: 'asc' }],
        skip: offset,
        take: limit + 1,
        include: {
          series: {
            include: { channel: { select: { name: true, thumbnail: true } } },
          },
        },
      }),
      this.prisma.audioTrack.count({ where }),
    ]);

    const hasMore = rows.length > limit;
    return {
      items: rows.slice(0, limit).map((t) => this.mapTrackDto(t)),
      total,
      hasMore,
    };
  }

  private async searchChannelsPage(
    clean: string,
    offset: number,
    limit: number,
  ): Promise<{
    items: AudioChannelSummaryDto[];
    total: number;
    hasMore: boolean;
  }> {
    if (!clean) {
      return { items: [], total: 0, hasMore: false };
    }

    const where: Prisma.ChannelWhereInput = {
      isActive: true,
      audioSeries: { some: {} },
      OR: [
        { name: { contains: clean, mode: 'insensitive' } },
        { description: { contains: clean, mode: 'insensitive' } },
      ],
    };

    const [rows, total] = await Promise.all([
      this.prisma.channel.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: offset,
        take: limit + 1,
        select: {
          id: true,
          name: true,
          description: true,
          thumbnail: true,
          category: true,
          language: true,
          audioSeries: { select: { trackCount: true } },
        },
      }),
      this.prisma.channel.count({ where }),
    ]);

    const hasMore = rows.length > limit;
    const items: AudioChannelSummaryDto[] = rows.slice(0, limit).map((ch) => ({
      id: ch.id,
      name: ch.name,
      description: ch.description ?? null,
      thumbnail: ch.thumbnail ?? null,
      category: ch.category ?? null,
      language: ch.language ?? null,
      seriesCount: ch.audioSeries?.length ?? 0,
      trackCount: (ch.audioSeries ?? []).reduce(
        (sum, s) => sum + (s.trackCount ?? 0),
        0,
      ),
    }));

    return { items, total, hasMore };
  }

  // ===========================================================================
  // Stream Resolution (JSON StreamResolution)
  // ===========================================================================

  private async resolveAudioComUrl(audioComId: string): Promise<string> {
    const token =
      this.configService?.get<string>('AUDIO_COM_TOKEN') ||
      process.env.AUDIO_COM_TOKEN;
    if (!token) {
      throw new HttpException(
        'Audio service not configured',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    return this.cached(`audiocom:${audioComId}`, TTL_STREAM_SEC, async () => {
      const response = await fetch(
        `https://api.audio.com/v1/audio/view?id=${encodeURIComponent(audioComId)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        },
      );

      if (!response.ok) {
        throw new HttpException(
          'Failed to resolve audio stream from Audio.com',
          response.status,
        );
      }

      const data: any = await response.json();
      const play = data?.play || {};
      const streamUrl = play.url || play.stream_url || play.streamUrl;

      if (!streamUrl) {
        throw new HttpException(
          'Stream URL not found on Audio.com',
          HttpStatus.NOT_FOUND,
        );
      }

      return streamUrl;
    });
  }

  async resolveStream(id: string): Promise<StreamResolutionDto> {
    const track = await this.prisma.audioTrack.findUnique({
      where: { id },
    });

    const fallbackUrls: string[] = [];
    let resolvedUrl: string | null = null;

    if (track?.streamUrl && !this.isAudioComUrl(track.streamUrl)) {
      resolvedUrl = track.streamUrl;
    } else if (track?.audioUrl && !this.isAudioComUrl(track.audioUrl)) {
      resolvedUrl = track.audioUrl;
    } else {
      const audioComId =
        this.extractAudioComId(track?.audioUrl) ||
        this.extractAudioComId(track?.streamUrl) ||
        id;
      resolvedUrl = await this.resolveAudioComUrl(audioComId);
    }

    if (track?.fallbackUrl && track.fallbackUrl !== resolvedUrl) {
      fallbackUrls.push(track.fallbackUrl);
    }
    if (
      track?.audioUrl &&
      track.audioUrl !== resolvedUrl &&
      !this.isAudioComUrl(track.audioUrl) &&
      !fallbackUrls.includes(track.audioUrl)
    ) {
      fallbackUrls.push(track.audioUrl);
    }

    const expiresAt = new Date(
      Date.now() + 15 * 60 * 1000,
    ).toISOString();

    return {
      trackId: track?.id ?? id,
      streamUrl: resolvedUrl,
      expiresAt,
      seekable: track?.seekable ?? true,
      fallbackUrls,
      alignmentOffsetSeconds:
        typeof track?.alignmentOffsetSeconds === 'number'
          ? track.alignmentOffsetSeconds
          : null,
      youtubeVideoId: track?.youtubeVideoId ?? null,
    };
  }

  private isAudioComUrl(url?: string | null): boolean {
    if (!url) return false;
    return /(^https?:\/\/)?([a-z0-9-]+\.)?audio\.com\//i.test(url);
  }

  private extractAudioComId(url?: string | null): string | null {
    if (!url) return null;
    const match = url.match(/audio\.com\/(?:.*\/)?(\d{6,})(?:[/?#]|$)/i);
    return match ? match[1] : null;
  }

  // ===========================================================================
  // Track by YouTube Video ID (zero speaker, with alignmentOffsetSeconds)
  // ===========================================================================

  async findTrackByYoutubeId(videoId: string): Promise<AudioTrackDto | null> {
    if (!videoId) return null;
    return this.cached(`yt:${videoId}`, TTL_CATALOG_SEC, async () => {
      const track = await this.prisma.audioTrack.findFirst({
        where: { youtubeVideoId: videoId },
        include: {
          series: {
            include: {
              channel: { select: { name: true, thumbnail: true } },
            },
          },
        },
      });
      if (!track) return null;
      return this.mapTrackDto(track);
    });
  }

  // ===========================================================================
  // Offline Sync Data (Zero Speaker)
  // ===========================================================================

  async getSyncData(sinceTimestamp?: number) {
    if (sinceTimestamp) {
      const date = new Date(sinceTimestamp);
      const changedSeries = await this.prisma.audioSeries.findMany({
        where: { updatedAt: { gt: date } },
        include: { channel: { select: { name: true, thumbnail: true } } },
        orderBy: { updatedAt: 'desc' },
      });
      const newTracks = await this.prisma.audioTrack.findMany({
        where: { updatedAt: { gt: date } },
        include: {
          series: {
            include: { channel: { select: { name: true, thumbnail: true } } },
          },
        },
        orderBy: [{ sequence: 'asc' }, { publishedAt: 'asc' }, { id: 'asc' }],
      });
      const seriesMap = new Map<string, any>();
      for (const series of changedSeries) {
        seriesMap.set(series.id, {
          ...this.mapSeriesDto(series),
          tracks: [],
        });
      }
      for (const track of newTracks) {
        if (!seriesMap.has(track.seriesId)) {
          seriesMap.set(track.seriesId, {
            ...this.mapSeriesDto(track.series),
            tracks: [],
          });
        }
        seriesMap.get(track.seriesId).tracks.push(this.mapTrackDto(track));
      }
      return Array.from(seriesMap.values());
    }

    const seriesRows = await this.prisma.audioSeries.findMany({
      include: {
        tracks: {
          orderBy: [{ sequence: 'asc' }, { publishedAt: 'asc' }, { id: 'asc' }],
        },
        channel: { select: { name: true, thumbnail: true } },
      },
      orderBy: { title: 'asc' },
    });
    return seriesRows.map((series) => ({
      ...this.mapSeriesDto(series),
      tracks: (series.tracks ?? []).map((t) => this.mapTrackDto(t, series)),
    }));
  }
}
