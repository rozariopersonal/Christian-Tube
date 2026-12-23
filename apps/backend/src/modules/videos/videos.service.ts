import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
  Logger,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { EmbeddingService } from "../embedding/embedding.service";
import { CacheService } from "../cache/cache.service";
import { parseYoutubeVideoInput, YoutubeService } from "../youtube/youtube.service";
import { VideoCaptionStatusLookup } from "../youtube/video-caption-status";
import { VideoSearchCandidateCache } from "./video-search-candidate-cache";
import { HydratedVideo, videoSearchHydrationSql } from "./video-search-hydration";
import { VideoVectorService } from "../video-vector/video-vector.service";
import { AdminPushService } from "../notifications/admin-push.service";
import { slugifyGroupName } from "../video-groups/video-groups.service";
import {
  ApproveVideoRequestDto,
  CreateCuratedVideoDto,
  MediaKindValue,
  SubmitVideoRequestDto,
  UpdateCuratedVideoDto,
} from "./dto/curated-video.dto";

interface VideoQuery {
  category?: string;
  type?: "VIDEO" | "SHORT" | "ALL";
  channelId?: string;
  channelIds?: string | string[];
  groupId?: string;
  groupIds?: string | string[];
  includeGroups?: boolean | string;
  search?: string;
  sort?: "latest" | "popular" | "oldest" | "relevance";
  limit?: number;
  offset?: number;
  publishedBefore?: string;
  beforeId?: string;
  publishedAfter?: string;
  afterId?: string;
}

interface BaseFilterSql {
  clause: string;
  params: any[];
}

interface CandidateListCacheEntry {
  ids: string[];
  degraded: boolean;
}

const YOUTUBE_URL_ID_RE =
  /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i;
const RAW_YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

@Injectable()
export class VideosService implements OnModuleInit {
  private readonly logger = new Logger(VideosService.name);
  private readonly captionStatus = new VideoCaptionStatusLookup(
    (ids) => this.readCaptionEvidence(ids),
    async (ids) => this.youtubeService?.fetchVideosDetails(ids) ?? new Map(),
    (id, hasCaptions) => this.prisma.video.updateMany({
      where: { id },
      data: { hasCaptions },
    }),
  );

  lookupCaptionStatus(videoIds: unknown) {
    return this.captionStatus.lookup(videoIds);
  }

  private async readCaptionEvidence(ids: string[]) {
    const [videos, transcripts] = await Promise.all([
      this.prisma.video.findMany({
        where: { id: { in: ids } },
        select: { id: true, hasCaptions: true },
      }),
      // The transcriber marks text copied from real YouTube caption tracks as
      // 'caption'; audio-only ASR uses a different source and is not evidence.
      // Select only the IDs, not the transcript text.
      this.prisma.transcription.findMany({
        where: { videoId: { in: ids }, source: 'caption', content: { not: '' } },
        select: { videoId: true },
      }).catch(() => []),
    ]);
    const verified = new Set(transcripts.map((record) => record.videoId));
    return videos.map((video) => ({
      id: video.id,
      hasCaptions: verified.has(video.id) ? true : video.hasCaptions,
    }));
  }
  private inactiveChannelCache: { ids: string[]; expiresAt: number } | null = null;
  private inactiveGroupCache: { ids: string[]; expiresAt: number } | null = null;
  private readonly searchCandidates = new VideoSearchCandidateCache();

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly embeddingService: EmbeddingService,
    @Optional() private readonly cache?: CacheService,
    @Optional() private readonly youtubeService?: YoutubeService,
    @Optional() private readonly videoVector?: VideoVectorService,
    @Optional() private readonly push?: AdminPushService,
  ) {}

  async onModuleInit() {
    if (process.env.NODE_ENV === "test") return;
    // Staging and V2 install search indexes through verified migrations.
    if (process.env.STAGING_SCHEMA_READY === "true" &&
        (process.env.STAGING_CHANNEL === "alpha" || process.env.STAGING_CHANNEL === "beta")) return;
    if (process.env.PRODUCTION_GENERATION === "v2" && process.env.PROD_V2_MIGRATIONS_READY === "true") return;
    // Install searchVector trigger idempotently and backfill NULL rows in 1k batches without blocking boot.
    setTimeout(() => {
      this.ensureSearchVectorTriggerAndBackfill().catch((err: any) => {
        this.logger.warn(`Search vector bootstrap note: ${err?.message || err}`);
      });
    }, 2000);
  }

  private async ensureSearchVectorTriggerAndBackfill(): Promise<void> {
    if (typeof (this.prisma as any).$executeRawUnsafe !== "function") return;
    try {
      // Self-heal extension, column, and GIN indexes even if `prisma db push` skipped due to unrelated schema drift.
      await this.prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
      await this.prisma.$executeRawUnsafe(`ALTER TABLE "Video" ADD COLUMN IF NOT EXISTS "searchVector" tsvector;`);
      await this.prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Video_searchVector_idx" ON "Video" USING GIN ("searchVector");`);
      await this.prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Video_title_trgm_idx" ON "Video" USING GIN ("title" gin_trgm_ops);`);
      await this.prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Video_channelName_trgm_idx" ON "Video" USING GIN ("channelName" gin_trgm_ops);`);

      await this.prisma.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION video_search_vector_update() RETURNS trigger AS $$
        BEGIN
          NEW."searchVector" :=
            setweight(to_tsvector('simple', coalesce(NEW.title, '')), 'A') ||
            setweight(to_tsvector('english', coalesce(NEW.title, '')), 'A') ||
            setweight(to_tsvector('simple', coalesce(NEW."channelName", '')), 'B') ||
            setweight(to_tsvector('english', coalesce(left(regexp_replace(coalesce(NEW.description, ''), '<!--.*?-->', ' ', 'gs'), 1000), '')), 'C');
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
      `);

      await this.prisma.$executeRawUnsafe(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'video_search_vector_trg') THEN
            CREATE TRIGGER video_search_vector_trg
            BEFORE INSERT OR UPDATE OF title, "channelName", description
            ON "Video"
            FOR EACH ROW
            EXECUTE FUNCTION video_search_vector_update();
          END IF;
        END $$;
      `);

      // Non-blocking batched backfill of 1,000 rows at a time (prevents 30k-row lock & WAL spike)
      for (let batch = 0; batch < 100; batch++) {
        const updated = await this.prisma.$executeRawUnsafe(`
          UPDATE "Video"
          SET "searchVector" =
            setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
            setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
            setweight(to_tsvector('simple', coalesce("channelName", '')), 'B') ||
            setweight(to_tsvector('english', coalesce(left(regexp_replace(coalesce(description, ''), '<!--.*?-->', ' ', 'gs'), 1000), '')), 'C')
          WHERE id IN (
            SELECT id FROM "Video" WHERE "searchVector" IS NULL LIMIT 1000 FOR UPDATE SKIP LOCKED
          );
        `);
        if (!updated || Number(updated) < 1000) break;
        await new Promise((r) => setTimeout(r, 100));
      }
    } catch (err: any) {
      this.logger.warn(`searchVector trigger/backfill skipped: ${err?.message || err}`);
    }
  }

  private clampLimit(raw?: number): number {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return 50;
    return Math.max(1, Math.min(100, Math.floor(n)));
  }

  private clampOffset(raw?: number): number {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.max(0, Math.min(10_000, Math.floor(n)));
  }

  private parseChannelIds(raw?: string | string[]): string[] {
    if (!raw) return [];
    const list = Array.isArray(raw) ? raw : raw.split(",");
    return list.map((id) => id.trim()).filter(Boolean);
  }

  private extractDirectYoutubeId(rawSearch: string): string | null {
    return parseYoutubeVideoInput(rawSearch).videoId;
  }

  private isTruthyFlag(raw?: boolean | string): boolean {
    if (raw === true) return true;
    if (typeof raw === "string") {
      return raw === "true" || raw === "1";
    }
    return false;
  }

  private buildFeedCacheKey(query: VideoQuery): string {
    const channelIds = this.parseChannelIds(query.channelIds).join(",");
    const groupIds = this.parseChannelIds(query.groupIds).join(",");
    const incGrp = this.isTruthyFlag(query.includeGroups) ? "1" : "0";
    const limit = this.clampLimit(query.limit);
    const offset = this.clampOffset(query.offset);
    const search = (query.search || "").trim().toLowerCase().replace(/\s+/g, " ");
    const sort = query.sort || (search ? "relevance" : "latest");
    return [
      `type=${query.type || "VIDEO"}`,
      `sort=${query.sort || "latest"}`,
      `cat=${query.category || "All"}`,
      `ch=${query.channelId || ""}`,
      `chs=${channelIds}`,
      `grp=${query.groupId || ""}`,
      `grps=${groupIds}`,
      `incGrp=${incGrp}`,
      `sort=${sort}`,
      `q=${search}`,
      `lim=${limit}`,
      `off=${offset}`,
      `before=${query.publishedBefore || ""}`,
      `beforeId=${query.beforeId || ""}`,
      `after=${query.publishedAfter || ""}`,
      `afterId=${query.afterId || ""}`,
    ].join(":");
  }

  private buildSearchCandidateKey(query: VideoQuery): string {
    const channelIds = this.parseChannelIds(query.channelIds).join(",");
    const groupIds = this.parseChannelIds(query.groupIds).join(",");
    const incGrp = this.isTruthyFlag(query.includeGroups) ? "1" : "0";
    const search = (query.search || "").trim().toLowerCase().replace(/\s+/g, " ");
    return [
      `cand`,
      `type=${query.type || "VIDEO"}`,
      `cat=${query.category || "All"}`,
      `ch=${query.channelId || ""}`,
      `chs=${channelIds}`,
      `grp=${query.groupId || ""}`,
      `grps=${groupIds}`,
      `incGrp=${incGrp}`,
      `q=${search}`,
    ].join(":");
  }

  async findAll(query: VideoQuery) {
    const normalizedSearch = (query.search || "").trim();
    if (!normalizedSearch) {
      if (this.cache) {
        return this.cache.getOrSet(
          "videos",
          `feed:${this.buildFeedCacheKey(query)}`,
          86400,
          () => this.findAllUncached(query),
        );
      }
      return this.findAllUncached(query);
    }

    const effectiveSort = query.sort || "relevance";
    if (effectiveSort === "relevance") {
      return this.searchByRelevance(query, normalizedSearch);
    }

    if (this.cache) {
      return this.cache.getOrSet(
        "video-search",
        `sorted:${this.buildFeedCacheKey(query)}`,
        6 * 3600,
        () => this.searchSorted(query, normalizedSearch),
      );
    }
    return this.searchSorted(query, normalizedSearch);
  }

  private appendAndClause(where: any, clause: any) {
    where.AND = [...(where.AND || []), clause];
  }

  private applyActiveSourceVisibility(where: any) {
    this.appendAndClause(where, {
      OR: [
        { channel: { isActive: true } },
        {
          channelId: null,
          OR: [{ groupId: null }, { group: { isActive: true } }],
        },
      ],
    });
  }

  private async findAllUncached(query: VideoQuery) {
    const where: any = {};
    this.applyActiveSourceVisibility(where);

    this.applyVideoTypeFilter(where, query.type);
    this.applyCategoryFilter(where, query.category);
    this.applyChannelOrGroupFilter(where, query);

    if (query.publishedBefore) {
      const before = new Date(query.publishedBefore);
      if (!Number.isNaN(before.getTime())) {
        where.AND = [
          ...(where.AND || []),
          {
            OR: [
              { publishedAt: { lt: before } },
              ...(query.beforeId
                ? [{ publishedAt: before, id: { lt: query.beforeId } }]
                : []),
            ],
          },
        ];
      }
    }

    if (query.publishedAfter) {
      const after = new Date(query.publishedAfter);
      if (!Number.isNaN(after.getTime())) {
        where.AND = [
          ...(where.AND || []),
          { OR: [
            { publishedAt: { gt: after } },
            ...(query.afterId ? [{ publishedAt: after, id: { gt: query.afterId } }] : []),
          ] },
        ];
      }
    }

    const limit = this.clampLimit(query.limit);
    const offset = this.clampOffset(query.offset);
    return this.fetchKeywords(where, limit, offset, query.sort);
  }

  private async searchByRelevance(query: VideoQuery, search: string) {
    const limit = this.clampLimit(query.limit);
    const offset = this.clampOffset(query.offset);

    // Cache top-100 fused candidate IDs across pages so infinite scroll = 1 Upstash op total.
    const loadCandidates = () => this.computeRelevanceCandidates(query, search);
    let entry: CandidateListCacheEntry;
    if (this.cache) {
      const key = this.buildSearchCandidateKey(query);
      const loadCached = () => this.cache!.getOrSet(
        "video-search", key, 6 * 3600, loadCandidates,
        { shouldCache: (val) => !val.degraded },
      );
      const version = await this.cache.getLocalCacheVersion("video-search");
      entry = version === undefined
        ? await loadCached()
        : await this.searchCandidates.getOrLoad(version, key, loadCached);
    } else {
      entry = await loadCandidates();
    }

    if (offset < entry.ids.length) {
      const pageIds = entry.ids.slice(offset, offset + limit);
      return this.fetchEnrichedByIds(pageIds, query);
    }

    // Fall through to Neon lexical pagination past the top-100 fused window.
    if (entry.ids.length >= 100) {
      const extraIds = await this.lexicalSearchIds(query, search, limit, offset);
      const seen = new Set(entry.ids);
      const filtered = extraIds.filter((id) => !seen.has(id));
      return this.fetchEnrichedByIds(filtered, query);
    }

    return [];
  }

  private async computeRelevanceCandidates(
    query: VideoQuery,
    search: string,
  ): Promise<CandidateListCacheEntry> {
    const directId = this.extractDirectYoutubeId(search);
    const channelIds = this.parseChannelIds(query.channelIds);
    const groupIds = this.parseChannelIds(query.groupIds);
    const includeGroups = this.isTruthyFlag(query.includeGroups);
    const useUpstash = Boolean(this.videoVector?.isEnabled());

    const excludeChannelIds =
      useUpstash && !query.channelId ? await this.getInactiveChannelIds() : [];
    const excludeGroupIds =
      useUpstash && !query.groupId ? await this.getInactiveGroupIds() : [];

    const vectorPromise = useUpstash
      ? this.videoVector!.query(
          search,
          {
            type: query.type || "VIDEO",
            category: query.category,
            channelId: query.channelId,
            channelIds: channelIds.length > 0 ? channelIds : undefined,
            groupId: query.groupId,
            groupIds: groupIds.length > 0 ? groupIds : undefined,
            includeCurated: includeGroups,
            excludeMediaKinds:
              query.type !== "SHORT" && query.type !== "ALL" ? ["SONG"] : undefined,
            excludeChannelIds:
              excludeChannelIds.length > 0 ? excludeChannelIds : undefined,
            excludeGroupIds:
              excludeGroupIds.length > 0 ? excludeGroupIds : undefined,
          },
          channelIds.length > 25 ? 200 : 100,
        )
      : Promise.resolve({ ids: [] as string[], degraded: false });

    const [vectorRes, lexicalIds] = await Promise.all([
      vectorPromise,
      this.lexicalSearchIds(query, search, 100, 0),
    ]);

    const lists: string[][] = [];
    if (directId) lists.push([directId]);
    if (lexicalIds.length > 0) lists.push(lexicalIds);
    if (vectorRes.ids.length > 0) lists.push(vectorRes.ids);

    let fused = lists.length > 0 ? this.fuseRanks(lists) : [];
    if (directId) {
      fused = [directId, ...fused.filter((id) => id !== directId)];
    }

    return {
      ids: fused.slice(0, 120),
      degraded: vectorRes.degraded,
    };
  }

  private async searchSorted(query: VideoQuery, search: string) {
    const limit = this.clampLimit(query.limit);
    const offset = this.clampOffset(query.offset);
    const ids = await this.lexicalSearchIds(query, search, limit, offset, query.sort);
    if (ids.length > 0) {
      return this.fetchEnrichedByIds(ids, query);
    }
    return [];
  }

  private async getInactiveGroupIds(): Promise<string[]> {
    if (this.inactiveGroupCache && Date.now() < this.inactiveGroupCache.expiresAt) {
      return this.inactiveGroupCache.ids;
    }
    try {
      if (typeof (this.prisma as any).videoGroup?.findMany !== "function") return [];
      const rows = await this.prisma.videoGroup.findMany({
        where: { isActive: false },
        select: { id: true },
        take: 20,
      });
      const ids = rows.map((r) => r.id);
      this.inactiveGroupCache = { ids, expiresAt: Date.now() + 60_000 };
      return ids;
    } catch {
      return [];
    }
  }

  private async getInactiveChannelIds(): Promise<string[]> {
    if (this.inactiveChannelCache && Date.now() < this.inactiveChannelCache.expiresAt) {
      return this.inactiveChannelCache.ids;
    }
    try {
      if (typeof (this.prisma as any).channel?.findMany !== "function") return [];
      const rows = await this.prisma.channel.findMany({
        where: { isActive: false },
        select: { id: true },
        take: 20,
      });
      const ids = rows.map((r) => r.id);
      this.inactiveChannelCache = { ids, expiresAt: Date.now() + 60_000 };
      return ids;
    } catch {
      return [];
    }
  }

  /**
   * Lexical + typo-tolerant search using Postgres FTS (searchVector GIN)
   * UNION ALL word_similarity (pg_trgm GIN) inside a PgBouncer-safe transaction.
   * Gracefully falls back to Prisma ILIKE if raw SQL / pg_trgm is unavailable.
   */
  private async lexicalSearchIds(
    query: VideoQuery,
    search: string,
    limit: number,
    offset: number,
    sort?: VideoQuery["sort"],
  ): Promise<string[]> {
    const clean = search.trim().slice(0, 200);
    if (!clean) return [];

    const hasTransaction =
      typeof (this.prisma as any).$transaction === "function" &&
      typeof (this.prisma as any).$queryRawUnsafe === "function";

    if (hasTransaction) {
      try {
        const filters = this.buildBaseFilterSql(query);
        const qIdx = filters.params.length + 1;
        const likeIdx = qIdx + 1;
        const innerLimIdx = likeIdx + 1;
        const limIdx = innerLimIdx + 1;
        const offIdx = limIdx + 1;
        const escapedLike = clean.toLowerCase().replace(/[\\%_]/g, "\\$&");
        const innerLimit = Math.min(500, Math.max(100, limit + offset));
        const params = [
          ...filters.params,
          clean,
          escapedLike,
          innerLimit,
          limit,
          offset,
        ];

        const innerOrderClause =
          sort === "popular"
            ? 'ORDER BY v."viewCount" DESC, v."publishedAt" DESC'
            : sort === "oldest"
              ? 'ORDER BY v."publishedAt" ASC'
              : sort === "latest"
                ? 'ORDER BY v."publishedAt" DESC'
                : 'ORDER BY score DESC, v."publishedAt" DESC';

        const outerOrderClause =
          sort === "popular"
            ? 'ORDER BY v."viewCount" DESC, v."publishedAt" DESC'
            : sort === "oldest"
              ? 'ORDER BY v."publishedAt" ASC'
              : sort === "latest"
                ? 'ORDER BY v."publishedAt" DESC'
                : 'ORDER BY MAX(c.score) DESC, v."publishedAt" DESC';

        const sql = `
          WITH fts AS (
            SELECT
              v.id,
              (
                ts_rank_cd(v."searchVector", websearch_to_tsquery('english', $${qIdx})) +
                ts_rank_cd(v."searchVector", websearch_to_tsquery('simple', $${qIdx})) +
                CASE WHEN lower(v.title) LIKE $${likeIdx} || '%' ESCAPE '\\' THEN 1.5
                     WHEN lower(v.title) LIKE '%' || $${likeIdx} || '%' ESCAPE '\\' THEN 0.8
                     ELSE 0 END
              ) AS score,
              v."viewCount",
              v."publishedAt"
            FROM "Video" v
            LEFT JOIN "Channel" c ON c.id = v."channelId"
            LEFT JOIN "VideoGroup" g ON g.id = v."groupId"
            WHERE (
                (v."channelId" IS NOT NULL AND c."isActive" = true)
                OR (v."channelId" IS NULL AND (v."groupId" IS NULL OR g."isActive" = true))
              )
              ${filters.clause}
              AND v."searchVector" IS NOT NULL
              AND (
                v."searchVector" @@ websearch_to_tsquery('english', $${qIdx})
                OR v."searchVector" @@ websearch_to_tsquery('simple', $${qIdx})
              )
            ${innerOrderClause}
            LIMIT $${innerLimIdx}
          ),
          trgm_matches AS (
            SELECT v.id FROM "Video" v WHERE $${qIdx} <% v.title
            UNION
            SELECT v.id FROM "Video" v WHERE $${qIdx} <% v."channelName"
            UNION
            SELECT v.id FROM "VideoGroup" g
            JOIN "Video" v ON v."groupId" = g.id
            WHERE g.name IS NOT NULL AND $${qIdx} <% g.name
          ),
          trgm AS (
            SELECT
              v.id,
              GREATEST(word_similarity($${qIdx}, v.title), word_similarity($${qIdx}, v."channelName")) AS score,
              v."viewCount",
              v."publishedAt"
            FROM trgm_matches m
            JOIN "Video" v ON v.id = m.id
            LEFT JOIN "Channel" c ON c.id = v."channelId"
            LEFT JOIN "VideoGroup" g ON g.id = v."groupId"
            WHERE (
                (v."channelId" IS NOT NULL AND c."isActive" = true)
                OR (v."channelId" IS NULL AND (v."groupId" IS NULL OR g."isActive" = true))
              )
              ${filters.clause}
            ${innerOrderClause}
            LIMIT $${innerLimIdx}
          ),
          combined AS (
            SELECT id, score FROM fts
            UNION ALL
            SELECT id, score FROM trgm
          )
          SELECT c.id
          FROM combined c
          JOIN "Video" v ON v.id = c.id
          GROUP BY c.id, v."viewCount", v."publishedAt"
          ${outerOrderClause}
          LIMIT $${limIdx}
          OFFSET $${offIdx}
        `;

        const rows: { id: string }[] = await this.prisma.$transaction(async (tx: any) => {
          await tx.$executeRawUnsafe(
            "SET LOCAL pg_trgm.word_similarity_threshold = 0.45",
          );
          return tx.$queryRawUnsafe(sql, ...params);
        });
        return rows.map((r) => r.id);
      } catch (err: any) {
        this.logger.warn(
          `FTS/trigram query failed, falling back to ILIKE: ${err?.message || err}`,
        );
      }
    }

    // Safe Prisma fallback (also used in unit tests without live Postgres)
    const keywordWhere: any = {};
    this.applyActiveSourceVisibility(keywordWhere);
    this.applyVideoTypeFilter(keywordWhere, query.type);
    this.applyCategoryFilter(keywordWhere, query.category);
    this.applyChannelOrGroupFilter(keywordWhere, query);
    this.appendAndClause(keywordWhere, { OR: this.searchTermClauses(clean) });

    const rows = await this.prisma.video.findMany({
      where: keywordWhere,
      select: { id: true },
      orderBy: this.resolveOrderBy(sort),
      take: limit,
      skip: offset,
    });
    return rows.map((r) => r.id);
  }

  private searchTermClauses(term: string) {
    return [
      { title: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } },
      { channelName: { contains: term, mode: "insensitive" } },
      { group: { name: { contains: term, mode: "insensitive" } } },
    ];
  }

  private applyVideoTypeFilter(where: any, type?: "VIDEO" | "SHORT" | "ALL") {
    if (type === "ALL") {
      where.mediaKind = { not: "SONG" };
    } else if (type === "SHORT") {
      where.type = "SHORT";
    } else {
      // Default to VIDEO so shorts and songs are never mixed into regular feeds or recommendations
      where.type = "VIDEO";
      where.mediaKind = { not: "SONG" };
    }
  }

  private applyCategoryFilter(where: any, category?: string) {
    if (category && category !== "All") {
      where.category = category;
    }
  }

  private applyChannelOrGroupFilter(where: any, query: VideoQuery) {
    const channelIds = this.parseChannelIds(query.channelIds);
    const groupIds = this.parseChannelIds(query.groupIds);
    const includeGroups = this.isTruthyFlag(query.includeGroups);
    const sourceOr: any[] = [];

    if (query.channelId) {
      sourceOr.push({ channelId: query.channelId });
    } else if (channelIds.length > 0) {
      sourceOr.push({ channelId: { in: channelIds } });
    }

    if (query.groupId) {
      sourceOr.push({ groupId: query.groupId });
    } else if (groupIds.length > 0) {
      sourceOr.push({ groupId: { in: groupIds } });
    } else if (includeGroups && (query.channelId || channelIds.length > 0)) {
      sourceOr.push({ groupId: { not: null } });
      sourceOr.push({ channelId: null });
    }

    if (sourceOr.length === 1) {
      this.appendAndClause(where, sourceOr[0]);
    } else if (sourceOr.length > 1) {
      this.appendAndClause(where, { OR: sourceOr });
    }
  }

  /**
   * Builds the shared WHERE fragment (type / category / channel / group) used by the
   * vector and lexical raw SQL queries, with positional parameter placeholders.
   */
  private buildBaseFilterSql(query: VideoQuery): BaseFilterSql {
    const params: any[] = [];
    const parts: string[] = [];

    if (query.type !== "ALL") {
      params.push(query.type === "SHORT" ? "SHORT" : "VIDEO");
      parts.push(`v.type = $${params.length}::"VideoType"`);
    }
    if (query.type !== "SHORT") {
      parts.push(`COALESCE(v."mediaKind"::text, 'VIDEO') != 'SONG'`);
    }

    if (query.category && query.category !== "All") {
      params.push(query.category);
      parts.push(`v.category = $${params.length}`);
    }

    const channelIds = this.parseChannelIds(query.channelIds);
    const groupIds = this.parseChannelIds(query.groupIds);
    const includeGroups = this.isTruthyFlag(query.includeGroups);
    const sourceClauses: string[] = [];

    if (query.channelId) {
      params.push(query.channelId);
      sourceClauses.push(`v."channelId" = $${params.length}`);
    } else if (channelIds.length > 0) {
      params.push(channelIds);
      sourceClauses.push(`v."channelId" = ANY($${params.length}::text[])`);
    }

    if (query.groupId) {
      params.push(query.groupId);
      sourceClauses.push(`v."groupId" = $${params.length}`);
    } else if (groupIds.length > 0) {
      params.push(groupIds);
      sourceClauses.push(`v."groupId" = ANY($${params.length}::text[])`);
    } else if (includeGroups && (query.channelId || channelIds.length > 0)) {
      sourceClauses.push(`v."groupId" IS NOT NULL OR v."channelId" IS NULL`);
    }

    if (sourceClauses.length === 1) {
      parts.push(`(${sourceClauses[0]})`);
    } else if (sourceClauses.length > 1) {
      parts.push(`(${sourceClauses.join(" OR ")})`);
    }

    return {
      clause: parts.length ? ` AND ${parts.join(" AND ")}` : "",
      params,
    };
  }

  /**
   * Returns enriched video rows in the given id order.
   */
  async lookupPublicVideos(value: unknown) {
    if (!Array.isArray(value) || value.length > 100 ||
        value.some((id) => typeof id !== 'string' || !id.trim() || id.length > 128)) {
      throw new BadRequestException('videoIds must contain at most 100 non-empty IDs');
    }
    const ids = [...new Set((value as string[]).map((id) => id.trim()))];
    return this.fetchEnrichedByIds(ids, { type: 'VIDEO' });
  }

  private async fetchEnrichedByIds(ids: string[], query?: VideoQuery) {
    if (!ids.length) return [];
    const where: any = { id: { in: ids } };
    this.applyActiveSourceVisibility(where);
    this.applyVideoTypeFilter(where, query?.type ?? "ALL");
    if (query) {
      this.applyChannelOrGroupFilter(where, query);
      this.applyCategoryFilter(where, query.category);
    }
    let videos: HydratedVideo[] | undefined;
    if (typeof this.prisma.$queryRaw === "function") {
      try {
        videos = await this.prisma.$queryRaw<HydratedVideo[]>(videoSearchHydrationSql(ids, {
          type: query?.type ?? "ALL",
          category: query?.category,
          channelId: query?.channelId,
          channelIds: this.parseChannelIds(query?.channelIds),
          groupId: query?.groupId,
          groupIds: this.parseChannelIds(query?.groupIds),
          includeGroups: this.isTruthyFlag(query?.includeGroups),
        }));
      } catch {
        this.logger.warn("Video search hydration failed; using Prisma relation reads.");
      }
    }
    videos ??= await this.prisma.video.findMany({
      where,
      include: {
        channel: { select: { id: true, name: true, thumbnail: true, subscriberCount: true } },
        group: { select: { id: true, name: true, iconName: true, iconColor: true } },
      },
    });
    const byId = new Map(videos.map((v) => [v.id, v]));
    return ids
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((v) => this.enrich(v));
  }

  /**
   * Reciprocal Rank Fusion over the two candidate lists.
   */
  private fuseRanks(lists: string[][], k = 60): string[] {
    const scores = new Map<string, number>();
    for (const list of lists) {
      list.forEach((id, i) => {
        scores.set(id, (scores.get(id) || 0) + 1 / (k + i + 1));
      });
    }
    return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }

  /**
   * Fuses dense title/description vectors, keyword matches, and transcript
   * idea-chunk vectors. Returns videos (enriched with their best content
   * match, when one exists) after a 3-way Reciprocal Rank Fusion.
   */
  private async hybridSearchWithContent(
    query: VideoQuery,
    vector: number[],
    limit: number,
    offset: number,
  ) {
    const [vectorIds, keywordIds] = await Promise.all([
      this.vectorTitleSearch(query, vector),
      this.keywordSearch(query),
    ]);

    const contentIds: string[] = [];
    const contentMatches = new Map<
      string,
      {
        title?: string;
        statement: string;
        quote?: string;
        scriptureRefs?: string[] | null;
        startSec?: number | null;
        endSec?: number | null;
        score: number;
      }
    >();

    const contentSearchEnabled = this.configService.get<boolean>(
      'contentSearch.enabled',
      true,
    );
    if (contentSearchEnabled) {
      const maxChunks = this.configService.get<number>(
        'contentSearch.maxChunks',
        60,
      );
      const rows = await this.contentChunkSearch(
        query,
        vector,
        maxChunks,
      ).catch((e: any) => {
        this.logger.warn(`Content search failed, skipping: ${e.message}`);
        return [];
      });
      for (const r of rows) {
        if (!contentMatches.has(r.videoId)) {
          contentMatches.set(r.videoId, r);
          contentIds.push(r.videoId);
        }
      }
    }

    const fusedIds = this.fuseRanks([vectorIds, keywordIds, contentIds]);
    const pageIds = fusedIds
      .filter(
        (id) =>
          vectorIds.includes(id) ||
          keywordIds.includes(id) ||
          contentIds.includes(id),
      )
      .slice(offset, offset + limit);

    const videos = this.fetchEnrichedByIds(pageIds);
    return (await videos).map((v: any) => {
      const m = contentMatches.get(v.id);
      if (m) v.contentMatch = { ...m, quote: m.quote ?? m.statement };
      return v;
    });
  }

  private async vectorTitleSearch(
    query: VideoQuery,
    vector: number[],
  ): Promise<string[]> {
    const filters = this.buildBaseFilterSql(query);

    const modelIdx = filters.params.length + 1;
    const versionIdx = modelIdx + 1;
    const vecIdx = versionIdx + 1;
    const vectorLiteral = `[${vector.join(',')}]`;
    const rawParams = [
      ...filters.params,
      this.embeddingService.modelName,
      this.embeddingService.modelVersion,
      vectorLiteral,
    ];

    const vectorSql = `
      SELECT v.id
      FROM "Video" v
      JOIN "VideoEmbedding" ve ON ve."videoId" = v.id
      LEFT JOIN "Channel" c ON c.id = v."channelId"
      LEFT JOIN "VideoGroup" g ON g.id = v."groupId"
      WHERE (
          (v."channelId" IS NOT NULL AND c."isActive" = true)
          OR (v."channelId" IS NULL AND (v."groupId" IS NULL OR g."isActive" = true))
        )
        ${filters.clause}
        AND ve."model" = $${modelIdx}
        AND ve."version" = $${versionIdx}
      ORDER BY ve.embedding <=> $${vecIdx}::vector
      LIMIT 100
    `;

    try {
      const rows: { id: string }[] = await this.prisma.$queryRawUnsafe(
        vectorSql,
        ...rawParams,
      );
      return rows.map((r) => r.id);
    } catch (e: any) {
      this.logger.warn(
        `Vector search failed, using keyword only: ${e.message}`,
      );
      return [];
    }
  }

  private async keywordSearch(query: VideoQuery): Promise<string[]> {
    const keywordWhere: any = {};
    this.applyActiveSourceVisibility(keywordWhere);
    this.applyVideoTypeFilter(keywordWhere, query.type);
    this.applyCategoryFilter(keywordWhere, query.category);
    this.applyChannelOrGroupFilter(keywordWhere, query);
    this.appendAndClause(keywordWhere, { OR: this.searchTermClauses(query.search) });

    const rows = await this.prisma.video.findMany({
      where: keywordWhere,
      select: { id: true },
      orderBy: { publishedAt: "desc" },
      take: 100,
    });
    return rows.map((r) => r.id);
  }

  /**
   * Discourse idea-chunk vector search. Returns the closest chunk per video
   * (best match only) so one video occupies one rank slot.
   */
  private async contentChunkSearch(
    query: VideoQuery,
    vector: number[],
    maxChunks: number,
  ) {
    const filters = this.buildBaseFilterSql(query);

    const modelIdx = filters.params.length + 1;
    const versionIdx = modelIdx + 1;
    const vecIdx = versionIdx + 1;
    const vectorLiteral = `[${vector.join(",")}]`;
    const rawParams = [
      ...filters.params,
      this.embeddingService.modelName,
      this.embeddingService.modelVersion,
      vectorLiteral,
    ];

    const sql = `
      WITH ranked AS (
        SELECT
          vc."videoId",
          vc.title,
          vc.content,
          vc."quoteText",
          vc."scriptureRefs",
          vc."startSec",
          vc."endSec",
          vc.embedding <=> $${vecIdx}::vector AS dist,
          ROW_NUMBER() OVER (
            PARTITION BY vc."videoId" ORDER BY vc.embedding <=> $${vecIdx}::vector
          ) AS rn
        FROM "VideoChunk" vc
        JOIN "Video" v ON v.id = vc."videoId"
        LEFT JOIN "Channel" c ON c.id = v."channelId"
        LEFT JOIN "VideoGroup" g ON g.id = v."groupId"
        WHERE (
            (v."channelId" IS NOT NULL AND c."isActive" = true)
            OR (v."channelId" IS NULL AND (v."groupId" IS NULL OR g."isActive" = true))
          )
          ${filters.clause}
          AND vc."model" = $${modelIdx}
          AND vc."version" = $${versionIdx}
      )
      SELECT "videoId", title, content, "quoteText", "scriptureRefs", "startSec", "endSec", dist
      FROM ranked
      WHERE rn = 1
      ORDER BY dist
      LIMIT $${vecIdx + 1}
    `;

    const rows: {
      videoId: string;
      title: string | null;
      content: string;
      quoteText: string | null;
      scriptureRefs: string[] | null;
      startSec: number | null;
      endSec: number | null;
      dist: number;
    }[] = await this.prisma.$queryRawUnsafe(sql, ...rawParams, maxChunks);

    return rows.map((r) => ({
      videoId: r.videoId,
      title: r.title ?? undefined,
      statement: r.content,
      quote: r.quoteText ?? undefined,
      scriptureRefs: r.scriptureRefs ?? undefined,
      startSec: r.startSec,
      endSec: r.endSec,
      score: -r.dist, // higher = closer (cosine distance is [0,2])
    }));
  }

  /**
   * Legacy hybrid search (title/description dense + keyword only). Kept for
   * backward compatibility with tests; production goes through
   * hybridSearchWithContent.
   */
  private async hybridSearch(
    query: VideoQuery,
    vector: number[],
    limit: number,
    offset: number,
  ) {
    const [vectorIds, keywordIds] = await Promise.all([
      this.vectorTitleSearch(query, vector),
      this.keywordSearch(query),
    ]);

    const fusedIds = this.fuseRanks([vectorIds, keywordIds]);
    const pageIds = fusedIds
      .filter((id) => vectorIds.includes(id) || keywordIds.includes(id))
      .slice(offset, offset + limit);

    return this.fetchEnrichedByIds(pageIds);
  }

  private resolveOrderBy(sort?: VideoQuery["sort"]) {
    if (sort === "popular") return { viewCount: "desc" as const };
    if (sort === "oldest") {
      return [{ publishedAt: "asc" as const }, { id: "asc" as const }];
    }
    return [{ publishedAt: "desc" as const }, { id: "desc" as const }];
  }

  private async fetchKeywords(
    where: any,
    limit: number,
    offset: number,
    sort?: VideoQuery["sort"],
  ) {
    const videos = await this.prisma.video.findMany({
      where,
      include: {
        channel: {
          select: {
            id: true,
            name: true,
            thumbnail: true,
            subscriberCount: true,
          },
        },
        group: {
          select: {
            id: true,
            name: true,
            iconName: true,
            iconColor: true,
          },
        },
      },
      orderBy: this.resolveOrderBy(sort),
      take: limit,
      skip: offset,
    });

    return videos.map((v) => this.enrich(v));
  }

  private enrich(v: any) {
    return {
      ...v,
      channelId: v.channelId ?? "",
      channelName: v.channelName || v.channel?.name || "Channel",
      channelAvatarUrl: v.channelThumbnail || v.channel?.thumbnail || null,
      channelTitle: v.channelName || v.channel?.name || "Channel",
      groupId: v.groupId ?? v.group?.id ?? null,
      groupName: v.group?.name ?? null,
      groupIconName: v.group?.iconName ?? null,
      groupIconColor: v.group?.iconColor ?? null,
    };
  }

  async getChannelPosition(id: string) {
    const video = await this.prisma.video.findUnique({
      where: { id },
      select: { id: true, channelId: true, groupId: true, publishedAt: true },
    });
    if (!video) throw new NotFoundException('Video not found');
    if (!video.channelId && !video.groupId) {
      return { newer: 0, older: 0 };
    }
    const base = video.channelId
      ? { channelId: video.channelId, type: 'VIDEO' as const, channel: { isActive: true } }
      : { groupId: video.groupId, type: 'VIDEO' as const };
    const [newer, older] = await Promise.all([
      this.prisma.video.count({ where: { ...base, OR: [
        { publishedAt: { gt: video.publishedAt } },
        { publishedAt: video.publishedAt, id: { gt: video.id } },
      ] } }),
      this.prisma.video.count({ where: { ...base, OR: [
        { publishedAt: { lt: video.publishedAt } },
        { publishedAt: video.publishedAt, id: { lt: video.id } },
      ] } }),
    ]);
    return { newer, older };
  }

  async findOne(id: string) {
    if (this.cache) {
      return this.cache.getOrSet("videos", `detail:${id}`, 86400, () =>
        this.findOneUncached(id),
      );
    }
    return this.findOneUncached(id);
  }

  private async findOneUncached(id: string) {
    const video = await this.prisma.video.findUnique({
      where: { id },
      select: {
        id: true,
        type: true,
        mediaKind: true,
        title: true,
        description: true,
        thumbnail: true,
        channelId: true,
        groupId: true,
        channelName: true,
        channelThumbnail: true,
        channelSubscriberCount: true,
        publishedAt: true,
        curatedAt: true,
        duration: true,
        hasCaptions: true,
        viewCount: true,
        tags: true,
        category: true,
        metadata: true,
        creatorUserId: true,
        creatorName: true,
        creatorEmail: true,
        sourceVideoId: true,
        clipStartTime: true,
        clipEndTime: true,
        cropOffsetX: true,
        audioUrl: true,
        createdAt: true,
        updatedAt: true,
        channel: true,
        group: {
          select: {
            id: true,
            name: true,
            slug: true,
            iconName: true,
            iconColor: true,
          },
        },
      },
    });

    if (!video) {
      throw new NotFoundException({
        message: "Video not found",
        error: "Not Found",
        statusCode: 404,
      });
    }

    return this.enrich(video);
  }

  async importShortVideo(body: {
    youtubeVideoId: string;
    sourceVideoId?: string;
    creatorName?: string;
    creatorEmail?: string;
    clipStartTime?: number;
    clipEndTime?: number;
    cropOffsetX?: number;
    title?: string;
    description?: string;
    category?: string;
  }) {
    const videoId = body.youtubeVideoId?.trim();
    if (!videoId) {
      throw new BadRequestException("youtubeVideoId is required");
    }

    if (!this.youtubeService) {
      throw new ServiceUnavailableException(
        "YouTube verification service is unavailable",
      );
    }

    const visibilityMap = await this.youtubeService.verifyVideosVisibility(
      [videoId],
      { allowShortsOAuth: true },
    );
    const visibility = visibilityMap.get(videoId);

    if (visibility?.status === "private") {
      await this.prisma.video
        .deleteMany({ where: { id: videoId } })
        .catch(() => {});
      await (this.prisma as any).shortCreation
        ?.deleteMany?.({ where: { youtubeVideoId: videoId } })
        .catch(() => {});
      await this.cache?.invalidate("videos", "channels");
      this.logger.warn(`Rejected private video import for ${videoId}`);
      throw new BadRequestException("Private videos cannot be imported");
    }

    if (visibility?.status === "error") {
      this.logger.warn(
        `Visibility check error for import ${videoId}: ${visibility.errorMessage || "unknown"}`,
      );
      throw new ServiceUnavailableException(
        "Unable to verify video visibility with YouTube",
      );
    }

    if (!visibility || visibility.status !== "eligible" || !visibility.item) {
      this.logger.warn(
        `Rejected unverified video import for ${videoId} (status: ${visibility?.status || "unknown"})`,
      );
      throw new BadRequestException(
        "Video visibility could not be verified on YouTube",
      );
    }

    const item = visibility.item;
    let title = body.title || "Inspirational Short";
    let description = body.description || "";
    let thumbnail = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
    let channelId =
      this.configService.get<string>("shorts.customChannelId") ||
      "UCSaJppP4zb2vivjxYfTqOKw";
    let channelName = "ChristianApp";
    let channelThumbnail: string | null = null;
    let publishedAt = new Date();
    let duration = "PT60S";

    let parsedMeta: any = {
      creatorName: body.creatorName,
      creatorEmail: body.creatorEmail,
      sourceVideoId: body.sourceVideoId,
      clipStartTime: body.clipStartTime,
      clipEndTime: body.clipEndTime,
      cropOffsetX: body.cropOffsetX ?? 0.0,
    };

    // If sourceVideoId is provided, inherit the original preacher's channel details
    if (body.sourceVideoId) {
      const sourceVideo = await this.prisma.video.findUnique({
        where: { id: body.sourceVideoId },
        include: { channel: true },
      });
      if (sourceVideo) {
        channelId = sourceVideo.channelId || channelId;
        channelName = sourceVideo.channelName || channelName;
        channelThumbnail = sourceVideo.channelThumbnail || null;
      }
    }

    const snippet = item.snippet;
    if (snippet) {
      title = snippet.title || title;
      description = snippet.description || description;
      thumbnail =
        snippet.thumbnails?.maxres?.url ||
        snippet.thumbnails?.high?.url ||
        snippet.thumbnails?.medium?.url ||
        thumbnail;
      publishedAt = snippet.publishedAt
        ? new Date(snippet.publishedAt)
        : publishedAt;
      duration = item.contentDetails?.duration || duration;

      // Parse embedded <!-- CT_META: {...} --> from description if present
      const jsonMatch = description.match(
        /<!--\s*CT_META:\s*(\{.*?\})\s*-->/s,
      );
      if (jsonMatch) {
        try {
          const meta = JSON.parse(jsonMatch[1]);
          parsedMeta.creatorName =
            meta.creatorName || parsedMeta.creatorName;
          parsedMeta.creatorEmail =
            meta.creatorEmail || parsedMeta.creatorEmail;
          parsedMeta.sourceVideoId =
            meta.sourceVideoId || parsedMeta.sourceVideoId;
          parsedMeta.clipStartTime =
            meta.startTime ?? parsedMeta.clipStartTime;
          parsedMeta.clipEndTime = meta.endTime ?? parsedMeta.clipEndTime;
        } catch (_) {}
      }
    }

    // Ensure Channel exists
    await this.prisma.channel.upsert({
      where: { id: channelId },
      update: {},
      create: {
        id: channelId,
        name: channelName,
        thumbnail: channelThumbnail,
        isActive: true,
        category: body.category || "General",
      },
    });

    // Upsert Video into database as a SHORT
    const savedVideo = await this.prisma.video.upsert({
      where: { id: videoId },
      update: {
        type: "SHORT",
        title,
        description,
        thumbnail,
        creatorName: parsedMeta.creatorName || null,
        creatorEmail: parsedMeta.creatorEmail || null,
        sourceVideoId: parsedMeta.sourceVideoId || null,
        clipStartTime:
          parsedMeta.clipStartTime != null
            ? Number(parsedMeta.clipStartTime)
            : null,
        clipEndTime:
          parsedMeta.clipEndTime != null
            ? Number(parsedMeta.clipEndTime)
            : null,
        cropOffsetX:
          parsedMeta.cropOffsetX != null ? Number(parsedMeta.cropOffsetX) : 0.0,
        clippedAt: new Date(),
        category: body.category || "General",
      },
      create: {
        id: videoId,
        type: "SHORT",
        title,
        description,
        thumbnail,
        channelId,
        channelName,
        channelThumbnail,
        publishedAt,
        duration,
        viewCount: 0,
        tags: ["#Shorts"],
        creatorName: parsedMeta.creatorName || null,
        creatorEmail: parsedMeta.creatorEmail || null,
        sourceVideoId: parsedMeta.sourceVideoId || null,
        clipStartTime:
          parsedMeta.clipStartTime != null
            ? Number(parsedMeta.clipStartTime)
            : null,
        clipEndTime:
          parsedMeta.clipEndTime != null
            ? Number(parsedMeta.clipEndTime)
            : null,
        cropOffsetX:
          parsedMeta.cropOffsetX != null ? Number(parsedMeta.cropOffsetX) : 0.0,
        clippedAt: new Date(),
        category: body.category || "General",
      },
    });

    // Re-queue embedding for existing videos (new rows default to pending)
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO "VideoPipelineStatus" ("videoId", "embedding", "updatedAt")
       VALUES ($1, jsonb_build_object('status', 'pending', 'error', NULL, 'hash', NULL), CURRENT_TIMESTAMP)
       ON CONFLICT ("videoId") DO UPDATE SET
         "embedding" = COALESCE("VideoPipelineStatus"."embedding", '{}'::jsonb)
                        || jsonb_build_object('status', 'pending', 'error', NULL, 'hash', NULL),
         "updatedAt" = CURRENT_TIMESTAMP`,
      savedVideo.id,
    );

    // Fire-and-forget Upstash Vector upsert using the full saved Prisma row
    this.videoVector?.upsertVideos([savedVideo]).catch((e: any) => {
      this.logger.warn(`Upstash vector upsert failed for short ${savedVideo.id}: ${e?.message || e}`);
    });

    await this.cache?.invalidate("videos", "channels", "video-search");

    this.logger.log(
      `Short imported and published: ${savedVideo.id} - "${savedVideo.title}"`,
    );
    return savedVideo;
  }

  // --- YouTube Video Search, Public Requests & Admin Curation ---

  private async invalidateCurationCaches() {
    this.inactiveGroupCache = null;
    await this.cache?.invalidate("videos", "video-search", "audio", "groups");
  }

  private async resolveOrCreateGroupTx(
    tx: any,
    opts: {
      groupId?: string | null;
      newGroupName?: string;
      newGroupIconName?: string;
      newGroupIconColor?: string;
    },
  ): Promise<{ id: string; name: string; iconName: string; iconColor: string } | null> {
    if (opts.newGroupName && opts.newGroupName.trim()) {
      const name = opts.newGroupName.trim();
      const slug = slugifyGroupName(name);
      const existing = await tx.videoGroup.findFirst({
        where: {
          OR: [{ slug }, { name: { equals: name, mode: "insensitive" } }],
        },
      });
      if (existing) {
        return existing;
      }
      return tx.videoGroup.create({
        data: {
          name,
          slug,
          iconName: opts.newGroupIconName || "folder",
          iconColor: opts.newGroupIconColor || "accent",
          isActive: true,
        },
      });
    }

    if (opts.groupId) {
      const group = await tx.videoGroup.findUnique({ where: { id: opts.groupId } });
      if (!group) {
        throw new NotFoundException(`VideoGroup ${opts.groupId} not found`);
      }
      return group;
    }

    return null;
  }

  private async syncAudioSeriesForVideoMove(
    video: any,
    nextKind: MediaKindValue,
    nextGroup: { id: string; name: string } | null,
  ) {
    const videoId = video.id;
    const prevSeriesRows = await this.prisma.audioTrack.findMany({
      where: { youtubeVideoId: videoId },
      select: { id: true, seriesId: true },
    });
    const prevSeriesIds = Array.from(new Set(prevSeriesRows.map((r) => r.seriesId)));

    if (nextKind === "SHORT") {
      if (prevSeriesRows.length > 0) {
        await this.prisma.audioTrack.deleteMany({ where: { youtubeVideoId: videoId } });
        for (const sid of prevSeriesIds) {
          const count = await this.prisma.audioTrack.count({ where: { seriesId: sid } });
          if (count === 0 && sid.startsWith("grp-")) {
            await this.prisma.audioSeries.deleteMany({ where: { id: sid } });
          } else {
            const latest = await this.prisma.audioTrack.findFirst({
              where: { seriesId: sid },
              orderBy: { publishedAt: "desc" },
              select: { publishedAt: true },
            });
            await this.prisma.audioSeries.updateMany({
              where: { id: sid },
              data: { trackCount: count, latestPublishedAt: latest?.publishedAt ?? null },
            });
          }
        }
        await this.cache?.invalidate('audio-catalog');
      }
      await this.prisma.$executeRawUnsafe(
        `INSERT INTO "VideoPipelineStatus" ("videoId", "ingest", "updatedAt")
         VALUES ($1, '{"status":"ignored","lastError":"Manually marked SHORT"}'::jsonb, CURRENT_TIMESTAMP)
         ON CONFLICT ("videoId") DO UPDATE SET
           "ingest" = COALESCE("VideoPipelineStatus"."ingest", '{}'::jsonb) || '{"status":"ignored"}'::jsonb,
           "updatedAt" = CURRENT_TIMESTAMP`,
        videoId,
      );
      return;
    }

    // VIDEO or SONG
    if (!video.audioUrl) {
      await this.prisma.$executeRawUnsafe(
        `INSERT INTO "VideoPipelineStatus" ("videoId", "ingest", "updatedAt")
         VALUES ($1, '{"status":"pending","lastError":null}'::jsonb, CURRENT_TIMESTAMP)
         ON CONFLICT ("videoId") DO UPDATE SET
           "ingest" = jsonb_build_object('status', 'pending', 'lastError', NULL),
           "updatedAt" = CURRENT_TIMESTAMP`,
        videoId,
      );
      return;
    }

    if (prevSeriesRows.length > 0) {
      const targetSeriesId =
        nextKind === "SONG"
          ? nextGroup
            ? `grp-song-${nextGroup.id}`
            : "grp-song-curated"
          : nextGroup
            ? `grp-yt-${nextGroup.id}`
            : video.channelId
              ? slugifyGroupName(video.channelName || "curated").replace(/-/g, "_")
              : "grp-yt-curated";
      const targetCategory = nextKind === "SONG" ? "Songs" : "YouTube";
      const targetTitle = nextGroup
        ? nextGroup.name
        : nextKind === "SONG"
          ? "Curated Songs"
          : video.channelId
            ? video.channelName
            : "Curated Videos";

      await this.prisma.audioSeries.upsert({
        where: { id: targetSeriesId },
        create: {
          id: targetSeriesId,
          title: targetTitle,
          description: `Audio sermons and messages from ${targetTitle}`,
          speaker: nextGroup ? "Curated Collection" : video.channelName || "Curated Collection",
          category: targetCategory,
          language: nextGroup ? "" : "English",
          coverUrl: nextGroup ? null : video.thumbnail,
          channelId: video.channelId || null,
          groupId: nextGroup?.id ?? null,
          trackCount: 0,
        },
        update: {
          title: targetTitle,
          category: targetCategory,
          groupId: nextGroup?.id ?? null,
        },
      });

      await this.prisma.audioTrack.updateMany({
        where: { youtubeVideoId: videoId },
        data: { seriesId: targetSeriesId },
      });

      for (const sid of new Set([...prevSeriesIds, targetSeriesId])) {
        const count = await this.prisma.audioTrack.count({ where: { seriesId: sid } });
        if (count === 0 && sid.startsWith("grp-")) {
          await this.prisma.audioSeries.deleteMany({ where: { id: sid } });
        } else {
          const latest = await this.prisma.audioTrack.findFirst({
            where: { seriesId: sid },
            orderBy: { publishedAt: "desc" },
            select: { publishedAt: true },
          });
          await this.prisma.audioSeries.updateMany({
            where: { id: sid },
            data: { trackCount: count, latestPublishedAt: latest?.publishedAt ?? null },
          });
        }
      }
      await this.cache?.invalidate('audio-catalog');
    }
  }

  async searchYoutubeVideos(q: string) {
    const clean = (q || "").trim();
    if (!clean) return [];
    if (!this.youtubeService) {
      throw new ServiceUnavailableException("YouTube service unavailable");
    }

    const load = async () => {
      const results = await this.youtubeService!.searchVideos(clean);
      if (results.length === 0) return [];

      const ids = results.map((r) => r.id);
      const ytChannelIds = results.map((r) => r.channelId).filter(Boolean);

      let existingMap = new Map<string, any>();
      let pendingMap = new Map<string, any>();
      let syncedChannelSet = new Set<string>();
      try {
        const [existingVideos, pendingReqs, existingChannels] = await Promise.all([
          this.prisma.video.findMany({
            where: { id: { in: ids } },
            select: {
              id: true,
              mediaKind: true,
              groupId: true,
              channelId: true,
              group: { select: { name: true } },
              channel: { select: { name: true } },
            },
          }),
          this.prisma.videoRequest.findMany({
            where: { youtubeVideoId: { in: ids }, status: "PENDING" },
            select: { youtubeVideoId: true, requestedKind: true },
          }),
          ytChannelIds.length > 0
            ? this.prisma.channel.findMany({
                where: { id: { in: ytChannelIds } },
                select: { id: true },
              })
            : Promise.resolve([]),
        ]);

        existingMap = new Map(existingVideos.map((v) => [v.id, v]));
        pendingMap = new Map(pendingReqs.map((r) => [r.youtubeVideoId, r]));
        syncedChannelSet = new Set(existingChannels.map((c) => c.id));
      } catch (e: any) {
        this.logger.warn(`searchYoutubeVideos enrichment skipped: ${e?.message ?? e}`);
      }

      return results.map((r) => {
        const existing = existingMap.get(r.id);
        const pending = pendingMap.get(r.id);
        return {
          ...r,
          isExisting: Boolean(existing),
          existingMediaKind: existing?.mediaKind ?? null,
          existingGroupId: existing?.groupId ?? null,
          existingGroupName: existing?.group?.name ?? null,
          existingChannelName: existing?.channel?.name ?? null,
          isPending: Boolean(pending),
          pendingKind: pending?.requestedKind ?? null,
          isChannelSynced: Boolean(r.channelId && syncedChannelSet.has(r.channelId)),
        };
      });
    };

    if (this.cache) {
      try {
        return await this.cache.getOrSet(
          "video-search",
          `yt-search:${clean.toLowerCase()}`,
          900,
          load,
        );
      } catch (err) {
        this.logger.warn(`searchYoutubeVideos cache failed, falling back: ${err}`);
      }
    }
    return load();
  }

  async listCuratedVideos(opts?: {
    groupId?: string;
    ungrouped?: boolean;
    mediaKind?: MediaKindValue;
    q?: string;
  }) {
    const where: any = {
      OR: [{ channelId: null }, { curatedAt: { not: null } }, { groupId: { not: null } }],
    };
    if (opts?.ungrouped || opts?.groupId === "UNGROUPED") {
      where.groupId = null;
    } else if (opts?.groupId) {
      where.groupId = opts.groupId;
    }
    if (opts?.mediaKind) {
      where.mediaKind = opts.mediaKind;
    }
    const q = opts?.q?.trim();
    if (q) {
      where.AND = [
        {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { channelName: { contains: q, mode: "insensitive" } },
          ],
        },
      ];
    }

    const rows = await this.prisma.video.findMany({
      where,
      include: {
        channel: { select: { id: true, name: true, thumbnail: true } },
        group: {
          select: { id: true, name: true, slug: true, iconName: true, iconColor: true },
        },
        pipelineStatus: { select: { ingest: true } },
      },
      orderBy: [{ curatedAt: "desc" }, { createdAt: "desc" }],
      take: 200,
    });

    return rows.map((v) => ({
      ...this.enrich(v),
      audioStatus:
        v.mediaKind === "SHORT"
          ? "skipped"
          : v.audioUrl
            ? "ready"
            : ((v.pipelineStatus?.ingest as any)?.status || "pending"),
    }));
  }

  async submitVideoRequest(dto: SubmitVideoRequestDto, submittedBy?: string) {
    if (!this.youtubeService) {
      throw new ServiceUnavailableException("YouTube service unavailable");
    }

    const resolved = await this.youtubeService.resolveVideoForCuration(
      dto.youtubeVideoId || dto.videoUrl,
    );

    const existingVideo = await this.prisma.video.findUnique({
      where: { id: resolved.id },
      select: { id: true, title: true },
    });
    if (existingVideo) {
      throw new ConflictException(`"${existingVideo.title}" is already in ChristianApp`);
    }

    const existingPending = await this.prisma.videoRequest.findFirst({
      where: { youtubeVideoId: resolved.id, status: "PENDING" },
    });
    if (existingPending) {
      throw new ConflictException("This video has already been submitted for approval");
    }

    if (submittedBy && submittedBy !== "Anonymous") {
      const pendingCount = await this.prisma.videoRequest.count({
        where: { submittedBy, status: "PENDING" },
      });
      if (pendingCount >= 10) {
        throw new BadRequestException("Pending video submission limit (10) reached");
      }
    }

    let requestedGroupName = dto.requestedGroupName?.trim() || null;
    let requestedGroupIcon = dto.requestedGroupIcon?.trim() || null;
    if (!requestedGroupName && dto.groupId) {
      const grp = await this.prisma.videoGroup.findUnique({
        where: { id: dto.groupId },
        select: { name: true, iconName: true },
      });
      if (grp) {
        requestedGroupName = grp.name;
        requestedGroupIcon = requestedGroupIcon || grp.iconName;
      }
    }

    const created = await this.prisma.videoRequest.create({
      data: {
        videoUrl: `https://www.youtube.com/watch?v=${resolved.id}`,
        youtubeVideoId: resolved.id,
        title: resolved.title || dto.title || "Untitled Video",
        thumbnail: resolved.thumbnail || dto.thumbnail || null,
        channelName: resolved.channelName || dto.channelName || "YouTube",
        duration: resolved.duration || dto.duration || "0:00",
        requestedKind: dto.requestedKind || "VIDEO",
        requestedGroupName,
        requestedGroupIcon,
        notes: dto.notes?.trim() || null,
        status: "PENDING",
        submittedBy: submittedBy || "Anonymous",
      },
    });

    if (this.push) {
      void this.push
        .notifyAdminRequest({
          kind: "video",
          requestId: created.id,
          title: created.title,
          submittedBy: created.submittedBy,
          mediaKind: created.requestedKind,
        })
        .catch((err: any) =>
          this.logger.warn(`Admin video request push failed: ${err?.message || err}`),
        );
    }
    return { status: "submitted", request: created };
  }

  async listVideoRequests(status?: string) {
    const normalized = status?.trim().toUpperCase();
    const where =
      normalized && normalized !== "ALL" ? { status: normalized } : undefined;
    return this.prisma.videoRequest.findMany({
      where,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 200,
    });
  }

  async approveVideoRequest(id: string, dto: ApproveVideoRequestDto) {
    if (!this.youtubeService) {
      throw new ServiceUnavailableException("YouTube service unavailable");
    }
    const existingReq = await this.prisma.videoRequest.findUnique({ where: { id } });
    if (!existingReq) throw new NotFoundException(`VideoRequest ${id} not found`);
    if (existingReq.status === "APPROVED") {
      const vid = await this.prisma.video.findUnique({
        where: { id: existingReq.youtubeVideoId },
        include: { group: true, channel: true },
      });
      return { status: "approved", video: vid ? this.enrich(vid) : null, request: existingReq };
    }

    const resolved = await this.youtubeService.resolveVideoForCuration(
      existingReq.youtubeVideoId,
    );
    const mediaKind: MediaKindValue = dto.mediaKind || existingReq.requestedKind || "VIDEO";
    const videoType = mediaKind === "SHORT" ? "SHORT" : "VIDEO";
    const category = mediaKind === "SONG" ? "Songs" : "Curated";

    const result = await this.prisma.$transaction(async (tx) => {
      const freshReq = await tx.videoRequest.findUnique({ where: { id } });
      if (!freshReq) throw new NotFoundException(`VideoRequest ${id} not found`);
      if (freshReq.status !== "PENDING") {
        return { req: freshReq, video: null, alreadyHandled: true };
      }

      const group = await this.resolveOrCreateGroupTx(tx, {
        groupId: dto.groupId,
        newGroupName: dto.newGroupName || existingReq.requestedGroupName || undefined,
        newGroupIconName:
          dto.newGroupIconName || existingReq.requestedGroupIcon || undefined,
        newGroupIconColor: dto.newGroupIconColor,
      });

      const existingVideo = await tx.video.findUnique({
        where: { id: resolved.id },
        select: { channelId: true },
      });

      const video = await tx.video.upsert({
        where: { id: resolved.id },
        update: {
          type: videoType,
          mediaKind,
          groupId: group?.id ?? null,
          curatedAt: new Date(),
          category,
          title: resolved.title,
          description: resolved.description,
          thumbnail: resolved.thumbnail,
          channelName: resolved.channelName,
          channelThumbnail: resolved.channelThumbnail,
          duration: resolved.duration,
          viewCount: resolved.viewCount,
        },
        create: {
          id: resolved.id,
          type: videoType,
          mediaKind,
          channelId: existingVideo?.channelId ?? null,
          groupId: group?.id ?? null,
          curatedAt: new Date(),
          title: resolved.title,
          description: resolved.description,
          thumbnail: resolved.thumbnail,
          channelName: resolved.channelName,
          channelThumbnail: resolved.channelThumbnail,
          publishedAt: resolved.publishedAt,
          duration: resolved.duration,
          viewCount: resolved.viewCount,
          tags: resolved.tags,
          category,
        },
        include: { group: true, channel: true },
      });

      const updatedReq = await tx.videoRequest.update({
        where: { id },
        data: { status: "APPROVED" },
      });

      return { req: updatedReq, video, group, alreadyHandled: false };
    });

    if (result.alreadyHandled || !result.video) {
      return { status: result.req.status.toLowerCase(), request: result.req };
    }

    await this.syncAudioSeriesForVideoMove(
      result.video,
      mediaKind,
      result.group ? { id: result.group.id, name: result.group.name } : null,
    );
    if (mediaKind !== "SONG") {
      this.videoVector?.upsertVideos([result.video]).catch(() => {});
    }
    await this.invalidateCurationCaches();

    return {
      status: "approved",
      request: result.req,
      video: this.enrich(result.video),
      embeddableWarning: !resolved.embeddable,
    };
  }

  async rejectVideoRequest(id: string, reason?: string) {
    const req = await this.prisma.videoRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException(`VideoRequest ${id} not found`);
    const updated = await this.prisma.videoRequest.update({
      where: { id },
      data: {
        status: "REJECTED",
        notes: reason?.trim() ? reason.trim() : req.notes,
      },
    });
    return { status: "rejected", request: updated };
  }

  async addCuratedVideo(dto: CreateCuratedVideoDto) {
    if (!this.youtubeService) {
      throw new ServiceUnavailableException("YouTube service unavailable");
    }

    const resolved = await this.youtubeService.resolveVideoForCuration(dto.videoUrlOrId);
    const mediaKind: MediaKindValue = dto.mediaKind || "VIDEO";
    const videoType = mediaKind === "SHORT" ? "SHORT" : "VIDEO";
    const category = mediaKind === "SONG" ? "Songs" : "Curated";

    const { video, group } = await this.prisma.$transaction(async (tx) => {
      const resolvedGroup = await this.resolveOrCreateGroupTx(tx, {
        groupId: dto.groupId,
        newGroupName: dto.newGroupName,
        newGroupIconName: dto.newGroupIconName,
        newGroupIconColor: dto.newGroupIconColor,
      });

      const existing = await tx.video.findUnique({
        where: { id: resolved.id },
        select: { channelId: true },
      });

      const nextTitle = dto.titleOverride?.trim() || resolved.title;
      const saved = await tx.video.upsert({
        where: { id: resolved.id },
        update: {
          type: videoType,
          mediaKind,
          groupId: resolvedGroup?.id ?? null,
          curatedAt: new Date(),
          category,
          title: nextTitle,
          description: resolved.description,
          thumbnail: resolved.thumbnail,
          channelName: resolved.channelName,
          channelThumbnail: resolved.channelThumbnail,
          duration: resolved.duration,
          viewCount: resolved.viewCount,
        },
        create: {
          id: resolved.id,
          type: videoType,
          mediaKind,
          channelId: existing?.channelId ?? null,
          groupId: resolvedGroup?.id ?? null,
          curatedAt: new Date(),
          title: nextTitle,
          description: resolved.description,
          thumbnail: resolved.thumbnail,
          channelName: resolved.channelName,
          channelThumbnail: resolved.channelThumbnail,
          publishedAt: resolved.publishedAt,
          duration: resolved.duration,
          viewCount: resolved.viewCount,
          tags: resolved.tags,
          category,
        },
        include: { group: true, channel: true },
      });

      // Auto-approve any pending VideoRequest matching this YouTube ID
      await tx.videoRequest.updateMany({
        where: { youtubeVideoId: resolved.id, status: "PENDING" },
        data: { status: "APPROVED" },
      });

      return { video: saved, group: resolvedGroup };
    });

    try {
      await this.syncAudioSeriesForVideoMove(
        video,
        mediaKind,
        group ? { id: group.id, name: group.name } : null,
      );
    } catch (err: any) {
      this.logger.warn(
        `syncAudioSeriesForVideoMove failed for ${video.id}: ${err?.message || err}`,
      );
    }

    if (mediaKind !== "SONG") {
      this.videoVector?.upsertVideos([video]).catch(() => {});
    } else {
      this.videoVector?.deleteIds([video.id]).catch(() => {});
    }
    try {
      await this.invalidateCurationCaches();
    } catch (err: any) {
      this.logger.warn(
        `invalidateCurationCaches failed for ${video.id}: ${err?.message || err}`,
      );
    }

    return {
      status: "added",
      video: this.enrich(video),
      embeddableWarning: !resolved.embeddable,
    };
  }

  async updateCuratedVideo(id: string, dto: UpdateCuratedVideoDto) {
    const existing = await this.prisma.video.findUnique({
      where: { id },
      include: { group: true, channel: true },
    });
    if (!existing) throw new NotFoundException(`Video ${id} not found`);

    const nextKind: MediaKindValue = dto.mediaKind || existing.mediaKind || "VIDEO";
    const nextType = nextKind === "SHORT" ? "SHORT" : "VIDEO";
    const nextCategory = nextKind === "SONG" ? "Songs" : "Curated";

    const { updated, group } = await this.prisma.$transaction(async (tx) => {
      const resolvedGroup =
        dto.groupId === null
          ? null
          : dto.groupId !== undefined || dto.newGroupName
            ? await this.resolveOrCreateGroupTx(tx, {
                groupId: dto.groupId,
                newGroupName: dto.newGroupName,
                newGroupIconName: dto.newGroupIconName,
                newGroupIconColor: dto.newGroupIconColor,
              })
            : existing.group;

      const saved = await tx.video.update({
        where: { id },
        data: {
          type: nextType,
          mediaKind: nextKind,
          groupId: resolvedGroup?.id ?? null,
          category: nextCategory,
          curatedAt: existing.curatedAt ?? new Date(),
          ...(dto.titleOverride?.trim() ? { title: dto.titleOverride.trim() } : {}),
        },
        include: { group: true, channel: true },
      });
      return { updated: saved, group: resolvedGroup };
    });

    await this.syncAudioSeriesForVideoMove(
      updated,
      nextKind,
      group ? { id: group.id, name: group.name } : null,
    );
    if (nextKind !== "SONG") {
      this.videoVector?.upsertVideos([updated]).catch(() => {});
    } else {
      this.videoVector?.deleteIds([updated.id]).catch(() => {});
    }
    await this.invalidateCurationCaches();
    return { status: "updated", video: this.enrich(updated) };
  }

  async deleteCuratedVideo(id: string) {
    const existing = await this.prisma.video.findUnique({
      where: { id },
      select: { id: true, channelId: true, groupId: true, curatedAt: true },
    });
    if (!existing) throw new NotFoundException(`Video ${id} not found`);

    if (existing.channelId) {
      // Belongs to an active/existing Channel: detach from group/curated without deleting channel's video
      await this.prisma.video.update({
        where: { id },
        data: { groupId: null, curatedAt: null },
      });
      await this.invalidateCurationCaches();
      return { status: "detached", id };
    }

    const tracks = await this.prisma.audioTrack.findMany({
      where: { youtubeVideoId: id },
      select: { seriesId: true },
    });
    await this.prisma.audioTrack.deleteMany({ where: { youtubeVideoId: id } });
    for (const sid of new Set(tracks.map((t) => t.seriesId))) {
      const count = await this.prisma.audioTrack.count({ where: { seriesId: sid } });
      if (count === 0 && sid.startsWith("grp-")) {
        await this.prisma.audioSeries.deleteMany({ where: { id: sid } });
      } else {
        const latest = await this.prisma.audioTrack.findFirst({
          where: { seriesId: sid },
          orderBy: { publishedAt: "desc" },
          select: { publishedAt: true },
        });
        await this.prisma.audioSeries.updateMany({
          where: { id: sid },
          data: { trackCount: count, latestPublishedAt: latest?.publishedAt ?? null },
        });
      }
    }

    await this.prisma.video.delete({ where: { id } });
    this.videoVector?.deleteIds([id]).catch(() => {});
    if (tracks.length) await this.cache?.invalidate('audio-catalog');
    await this.invalidateCurationCaches();
    return { status: "deleted", id };
  }
}
