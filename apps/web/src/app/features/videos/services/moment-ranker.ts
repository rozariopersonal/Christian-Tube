export type MomentMatchTier = 'best' | 'strong' | 'related';

export interface RankableMoment {
  id: string;
  videoId: string;
  title: string;
  speaker: string;
  startSeconds: number;
  endSeconds: number;
  score: number;
  text: string;
  tier: MomentMatchTier;
  relevance?: number;
}

export interface RankedMoment<T extends RankableMoment = RankableMoment> {
  moment: T;
  rank: number;
  tier: MomentMatchTier;
  relevance: number;
}

export interface MomentSummary {
  momentCount: number;
  videoCount: number;
}

export interface MomentRankerOptions {
  minScore?: number;
  relativeCutoff?: number;
  lexicalCheckFloor?: number;
  maxPerVideo?: number;
  mergeGapSeconds?: number;
}

export interface MomentRankQueryOptions {
  query?: string;
  expandedQuery?: string;
  reranked?: boolean;
}

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** Format seconds as `m:ss` or `h:mm:ss`. */
export function formatMomentTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Return the YouTube hqdefault thumbnail URL for valid 11-character IDs. */
export function getMomentThumbnailUrl(videoId: string): string | null {
  const id = videoId.trim();
  if (!YOUTUBE_VIDEO_ID_RE.test(id)) return null;
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

/**
 * Ranks, de-duplicates, and tiers raw semantic-search sermon moments.
 *
 * Uses relative scoring against the top hit (instead of hardcoded absolute
 * score cutoffs like 0.78/0.68), so Upstash HYBRID (RRF) scores (~0.01..0.033)
 * and cosine scores (~0.5..1.0) both tier accurately and deterministically.
 */
export class MomentRanker {
  static readonly defaultMinScore = 0.0;
  static readonly defaultRelativeCutoff = 0.25;
  static readonly defaultLexicalCheckFloor = 0.018;
  static readonly defaultMaxPerVideo = 2;
  static readonly mergeGapSeconds = 15;

  readonly minScore: number;
  readonly relativeCutoff: number;
  readonly lexicalCheckFloor: number;
  readonly maxPerVideo: number;
  readonly mergeGapSeconds: number;

  constructor(options: MomentRankerOptions = {}) {
    this.minScore = options.minScore ?? MomentRanker.defaultMinScore;
    this.relativeCutoff = options.relativeCutoff ?? MomentRanker.defaultRelativeCutoff;
    this.lexicalCheckFloor = options.lexicalCheckFloor ?? MomentRanker.defaultLexicalCheckFloor;
    this.maxPerVideo = options.maxPerVideo ?? MomentRanker.defaultMaxPerVideo;
    this.mergeGapSeconds = options.mergeGapSeconds ?? MomentRanker.mergeGapSeconds;
  }

  rank<T extends RankableMoment>(
    input: readonly T[],
    options: MomentRankQueryOptions = {},
  ): RankedMoment<T>[] {
    if (options.reranked) {
      return this.rankInOrder(input);
    }
    const normalizedQuery = (options.query ?? '').trim().toLowerCase();
    const tokens = MomentRanker.queryTokens(normalizedQuery);
    const normalizedExpanded = (options.expandedQuery ?? '').trim().toLowerCase();
    const lexicalTokens =
      normalizedExpanded.length > 0 && normalizedExpanded !== normalizedQuery
        ? Array.from(new Set([...tokens, ...MomentRanker.queryTokens(normalizedExpanded)]))
        : tokens;

    const scored: { moment: T; boosted: number }[] = [];
    for (const m of input) {
      if (!Number.isFinite(m.score) || m.score <= 0 || m.score < this.minScore) continue;
      const haystack = `${m.title} ${m.text}`.toLowerCase();
      if (
        lexicalTokens.length > 0 &&
        m.score < this.lexicalCheckFloor &&
        !MomentRanker.hasAnyTokenMatch(haystack, lexicalTokens)
      ) {
        continue;
      }
      const boosted = MomentRanker.boostedScore(m.score, haystack, normalizedQuery, tokens);
      scored.push({ moment: m, boosted });
    }

    if (scored.length === 0) return [];

    // Deterministic sort: boosted score desc, raw score desc, videoId asc, startSeconds asc.
    scored.sort((a, b) => {
      if (b.boosted !== a.boosted) return b.boosted - a.boosted;
      if (b.moment.score !== a.moment.score) return b.moment.score - a.moment.score;
      const vidCmp = a.moment.videoId.localeCompare(b.moment.videoId);
      if (vidCmp !== 0) return vidCmp;
      return a.moment.startSeconds - b.moment.startSeconds;
    });

    const topRaw = scored[0].boosted;
    const relFloor = topRaw * this.relativeCutoff;
    const kept: { moment: T; boosted: number }[] = [];
    const perVideo = new Map<string, number>();

    for (const entry of scored) {
      if (entry.boosted < relFloor) break;
      const m = entry.moment;
      const overlaps = kept.some(
        (k) =>
          k.moment.videoId === m.videoId &&
          m.startSeconds <= k.moment.endSeconds + this.mergeGapSeconds &&
          k.moment.startSeconds <= m.endSeconds + this.mergeGapSeconds,
      );
      if (overlaps) continue;
      const count = perVideo.get(m.videoId) ?? 0;
      if (count >= this.maxPerVideo) continue;
      perVideo.set(m.videoId, count + 1);
      kept.push(entry);
    }

    if (kept.length === 0) return [];

    const top = kept[0].boosted;
    return kept.map((entry, i) => {
      const rel = top <= 0 ? 0 : Math.min(1, Math.max(0, entry.boosted / top));
      const tier: MomentMatchTier =
        i === 0 || rel >= 0.92 ? 'best' : rel >= 0.75 ? 'strong' : 'related';
      return {
        moment: {
          ...entry.moment,
          tier,
          relevance: rel,
        },
        rank: i + 1,
        tier,
        relevance: rel,
      };
    });
  }

  /**
   * Server-reranked input is already best-first: preserve that order, skip
   * lexical boosting, and only drop weak/invalid scores, merge overlapping
   * same-video moments, and enforce the per-video cap. Tiers follow position.
   */
  private rankInOrder<T extends RankableMoment>(input: readonly T[]): RankedMoment<T>[] {
    const maxScore = input.reduce(
      (max, m) => (Number.isFinite(m.score) && m.score > max ? m.score : max),
      0,
    );
    const relFloor = maxScore * this.relativeCutoff;
    const kept: T[] = [];
    const perVideo = new Map<string, number>();

    for (const m of input) {
      if (!Number.isFinite(m.score) || m.score <= 0 || m.score < this.minScore || m.score < relFloor) {
        continue;
      }
      const overlaps = kept.some(
        (k) =>
          k.videoId === m.videoId &&
          m.startSeconds <= k.endSeconds + this.mergeGapSeconds &&
          k.startSeconds <= m.endSeconds + this.mergeGapSeconds,
      );
      if (overlaps) continue;
      const count = perVideo.get(m.videoId) ?? 0;
      if (count >= this.maxPerVideo) continue;
      perVideo.set(m.videoId, count + 1);
      kept.push(m);
    }

    return kept.map((moment, i) => {
      const rel = Math.min(1, Math.max(0, 1 - i / kept.length));
      const tier: MomentMatchTier = i === 0 ? 'best' : i <= 2 ? 'strong' : 'related';
      return {
        moment: {
          ...moment,
          tier,
          relevance: rel,
        },
        rank: i + 1,
        tier,
        relevance: rel,
      };
    });
  }

  static summarize<T extends RankableMoment>(moments: readonly RankedMoment<T>[]): MomentSummary {
    return {
      momentCount: moments.length,
      videoCount: new Set(moments.map((m) => m.moment.videoId)).size,
    };
  }

  private static queryTokens(normalizedQuery: string): string[] {
    if (!normalizedQuery) return [];
    const all = normalizedQuery
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 0);
    const long = all.filter((t) => t.length >= 3);
    return long.length > 0 ? long : all;
  }

  private static hasAnyTokenMatch(haystack: string, tokens: readonly string[]): boolean {
    return tokens.some((t) => haystack.includes(t));
  }

  private static boostedScore(
    baseScore: number,
    haystack: string,
    normalizedQuery: string,
    tokens: readonly string[],
  ): number {
    if (!normalizedQuery || tokens.length === 0) return baseScore;
    if (normalizedQuery.length >= 4 && haystack.includes(normalizedQuery)) {
      return baseScore * 1.35;
    }
    const matched = tokens.filter((t) => haystack.includes(t)).length;
    if (matched === 0) return baseScore;
    if (matched === tokens.length) return baseScore * 1.2;
    return baseScore * (1.0 + 0.1 * (matched / tokens.length));
  }
}
