import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { ApiService } from '../../../core/api/api.service';

import { MomentMatchTier, MomentRanker, RankableMoment } from './moment-ranker';
import { QueryExpanderService } from './query-expander.service';

export type { MomentMatchTier } from './moment-ranker';

export interface SermonMoment extends RankableMoment {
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

interface SermonRagConfigResponse {
  upstashVector?: {
    restUrl?: string;
    readOnlyToken?: string;
    namespace?: string;
  };
  geminiApiKey?: string;
  model?: string;
  proxySearch?: boolean;
}

export interface SearchMomentsOptions {
  isReformulation?: boolean;
}

export interface SearchMomentsWithExpansionResult {
  moments: SermonMoment[];
  expandedQuery: string;
  isReformulation: boolean;
  reranked: boolean;
}

interface RerankResponse {
  order?: unknown;
  reranked?: unknown;
  status?: unknown;
}

export interface RecordMomentClickParams {
  rank: number;
  score: number;
  videoId: string;
  latencySinceSearchMs?: number;
}

interface RawVectorHit {
  id?: string;
  score?: number;
  data?: string;
  metadata?: Record<string, unknown>;
}

/** Rank links for the AI prompt without changing the search result cards. */
export function rankMomentPromptSources(results: SermonMoment[]): SermonMoment[] {
  const ranked = results
    .filter(({ videoId, score }) => /^[A-Za-z0-9_-]{11}$/.test(videoId) && score > 0)
    .sort((a, b) => b.score - a.score);
  if (ranked.length === 0) return [];
  const cutoff = ranked[0].score * 0.25;
  return ranked.filter(({ score }) => score >= cutoff);
}

const MAX_PROXY_TOP_K = 50;
const REFORMULATION_WINDOW_MS = 30_000;
const MIN_RERANK_CANDIDATES = 3;
const RERANK_CANDIDATES = 20;
const RERANK_TIMEOUT_MS = 4_000;

@Injectable({ providedIn: 'root' })
export class SermonRagService {
  private readonly api = inject(ApiService);
  private readonly queryExpander = inject(QueryExpanderService);
  private readonly analytics = inject(WebAnalyticsService, { optional: true });
  private readonly ranker = new MomentRanker();

  private vectorUrl: string | null = null;
  private vectorToken: string | null = null;
  private namespace = 'video-chunks';
  private geminiApiKey: string | null = null;
  private geminiModel = 'gemini-2.5-flash';
  private configFetchedAt = 0;

  private lastSearchCompletedAt: number | null = null;
  private clickedSinceLastSearch = false;
  private lastIsReformulation = false;

  get isLastSearchReformulation(): boolean {
    return this.lastIsReformulation;
  }

  async searchMoments(
    query: string,
    topK = MAX_PROXY_TOP_K,
    opts?: SearchMomentsOptions,
  ): Promise<SermonMoment[]> {
    const result = await this.searchMomentsWithExpansion(query, topK, opts);
    return result.moments;
  }

  /**
   * Searches using the raw query and (when a Gemini key is configured) an
   * LLM-expanded semantic query in parallel, merging hits by chunk ID and
   * ranking with `expandedQuery`.
   */
  async searchMomentsWithExpansion(
    query: string,
    topK = MAX_PROXY_TOP_K,
    opts?: SearchMomentsOptions,
  ): Promise<SearchMomentsWithExpansionResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { moments: [], expandedQuery: '', isReformulation: false, reranked: false };
    }

    const now = Date.now();
    const isReformulation =
      opts?.isReformulation ??
      (this.lastSearchCompletedAt !== null &&
        !this.clickedSinceLastSearch &&
        now >= this.lastSearchCompletedAt &&
        now - this.lastSearchCompletedAt <= REFORMULATION_WINDOW_MS);
    this.lastIsReformulation = isReformulation;

    const rawPromise = this.queryVector(trimmed, topK);
    const expandPromise = this.geminiApiKey
      ? this.queryExpander.expand(trimmed, {
          apiKey: this.geminiApiKey,
          model: this.geminiModel,
        })
      : Promise.resolve(trimmed);

    const [rawHits, expanded] = await Promise.all([rawPromise, expandPromise]);

    let finalHits = rawHits;
    let effectiveExpandedQuery = trimmed;

    if (expanded.length > 0 && expanded.toLowerCase() !== trimmed.toLowerCase()) {
      try {
        const expandedHits = await this.queryVector(expanded, topK);
        finalHits = this.mergeHits(rawHits, expandedHits);
        effectiveExpandedQuery = expanded;
      } catch {
        // Keep raw hits if the secondary expanded query fails.
      }
    }

    const sorted = [...finalHits].sort((a, b) => b.score - a.score);
    const { hits, reranked } = await this.rerankHits(trimmed, sorted);

    const ranked = this.ranker
      .rank(hits, {
        query: trimmed,
        expandedQuery: effectiveExpandedQuery,
        reranked,
      })
      .map((r) => r.moment);

    this.lastSearchCompletedAt = Date.now();
    this.clickedSinceLastSearch = false;

    return {
      moments: ranked,
      expandedQuery: effectiveExpandedQuery,
      isReformulation,
      reranked,
    };
  }

  /**
   * Asks the backend to optionally reorder the top candidates with Gemini.
   * Any failure, timeout, disabled flag, or malformed response leaves the
   * vector-score order untouched so search never fails because of reranking.
   */
  private async rerankHits(
    query: string,
    sorted: SermonMoment[],
  ): Promise<{ hits: SermonMoment[]; reranked: boolean }> {
    const head = sorted.filter((h) => h.id.trim().length > 0).slice(0, RERANK_CANDIDATES);
    if (head.length < MIN_RERANK_CANDIDATES) {
      return { hits: sorted, reranked: false };
    }
    try {
      const res = await firstValueFrom(
        this.api
          .post<RerankResponse>('/api/sermon-rag/rerank', {
            query: query.slice(0, 1000),
            ids: head.map((h) => h.id),
          })
          .pipe(timeout(RERANK_TIMEOUT_MS)),
      );
      if (
        res?.reranked !== true ||
        !Array.isArray(res.order) ||
        !res.order.every((id) => typeof id === 'string')
      ) {
        return { hits: sorted, reranked: false };
      }
      const byId = new Map(head.map((h) => [h.id, h]));
      const ordered: SermonMoment[] = [];
      const used = new Set<string>();
      for (const id of res.order as string[]) {
        const hit = byId.get(id);
        if (hit && !used.has(hit.id)) {
          used.add(hit.id);
          ordered.push(hit);
        }
      }
      if (ordered.length === 0) {
        return { hits: sorted, reranked: false };
      }
      for (const hit of sorted) {
        const key = hit.id.trim().length > 0 ? hit.id : `${hit.videoId}:${hit.startSeconds}`;
        if (!used.has(key)) {
          used.add(key);
          ordered.push(hit);
        }
      }
      return { hits: ordered, reranked: true };
    } catch {
      return { hits: sorted, reranked: false };
    }
  }

  /** Tracks a click on a ranked moment result and resets reformulation tracking. */
  recordResultClick(params: RecordMomentClickParams): void {
    this.clickedSinceLastSearch = true;
    const latencySinceSearchMs =
      params.latencySinceSearchMs ??
      (this.lastSearchCompletedAt !== null
        ? Math.max(0, Date.now() - this.lastSearchCompletedAt)
        : 0);
    try {
      this.analytics?.trackFeatureAction('sermon_rag', 'vector_result_clicked', {
        source: 'sermon_moments',
        rank: params.rank,
        score: params.score,
        videoId: params.videoId,
        latencySinceSearchMs,
      });
    } catch {
      // Telemetry failures must never disrupt playback navigation.
    }
  }

  private async queryVector(trimmed: string, topK: number): Promise<SermonMoment[]> {
    // Prefer the backend /api/sermon-rag/search proxy so browser CORS/CSP and
    // missing client readOnlyToken config never break web moment search.
    try {
      const res = await firstValueFrom(
        this.api.post<{ results?: RawVectorHit[] }>('/api/sermon-rag/search', {
          query: trimmed,
          topK: Math.max(1, Math.min(MAX_PROXY_TOP_K, Math.floor(topK))),
        }),
      );
      return (res.results ?? [])
        .map((item) => this.mapHit(item))
        .filter((m) => m.videoId.length > 0);
    } catch {
      // Fallback to direct Upstash Vector query if backend proxy is unavailable.
      return this.searchDirect(trimmed, topK);
    }
  }

  private async searchDirect(trimmed: string, topK: number): Promise<SermonMoment[]> {
    await this.ensureConfigured();

    const url = `${this.vectorUrl}/query-data/${encodeURIComponent(this.namespace)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.vectorToken}`,
      },
      body: JSON.stringify({
        data: trimmed,
        topK: Math.max(1, Math.min(MAX_PROXY_TOP_K, Math.floor(topK))),
        includeMetadata: true,
        includeData: true,
        queryMode: 'HYBRID',
      }),
    });

    if (!response.ok) {
      throw new Error(`Moment search failed (${response.status})`);
    }

    const payload = (await response.json()) as {
      result?: RawVectorHit[];
    };

    const hits = payload.result ?? [];
    return hits
      .map((item) => this.mapHit(item))
      .filter((m) => m.videoId.length > 0);
  }

  private mergeHits(rawHits: SermonMoment[], expandedHits: SermonMoment[]): SermonMoment[] {
    const merged = new Map<string, SermonMoment>();
    for (const hit of [...rawHits, ...expandedHits]) {
      const key =
        hit.id.trim().length > 0 ? hit.id : `${hit.videoId}:${hit.startSeconds}`;
      const existing = merged.get(key);
      if (!existing || hit.score > existing.score) {
        merged.set(key, hit);
      }
    }
    return Array.from(merged.values());
  }

  async loadConfiguration(forceRefresh = false): Promise<void> {
    const now = Date.now();
    if (
      !forceRefresh &&
      this.vectorUrl &&
      this.vectorToken &&
      now - this.configFetchedAt < 12 * 60 * 60 * 1000
    ) {
      return;
    }

    const data = await firstValueFrom(
      this.api.get<SermonRagConfigResponse>('/api/sermon-rag/config'),
    );
    const rawGeminiKey = (data.geminiApiKey ?? '').trim();
    this.geminiApiKey = rawGeminiKey.length > 0 ? rawGeminiKey : null;
    const rawGeminiModel = (data.model ?? '').trim();
    if (rawGeminiModel.length > 0) {
      this.geminiModel = rawGeminiModel;
    }

    const vector = data.upstashVector;
    const restUrl = (vector?.restUrl ?? '').trim().replace(/\/+$/, '');
    const token = (vector?.readOnlyToken ?? '').trim();
    if (!data.proxySearch && (!restUrl || !token)) {
      throw new Error('Moment search is not configured.');
    }

    this.vectorUrl = restUrl || null;
    this.vectorToken = token || null;
    this.namespace = (vector?.namespace ?? 'video-chunks').trim() || 'video-chunks';
    this.configFetchedAt = now;
  }

  private async ensureConfigured(): Promise<void> {
    await this.loadConfiguration();
    if (!this.vectorUrl || !this.vectorToken) {
      throw new Error('Moment search is not configured.');
    }
  }

  private mapHit(item: RawVectorHit): SermonMoment {
    const meta = item.metadata ?? {};
    const videoId = String(meta['videoId'] ?? meta['video_id'] ?? '').trim();
    const title = String(
      meta['videoTitle'] ?? meta['video_title'] ?? meta['title'] ?? 'Sermon',
    ).trim();
    const speaker = String(
      meta['channelName'] ??
        meta['channel_name'] ??
        meta['speakerName'] ??
        meta['speaker_name'] ??
        meta['speaker'] ??
        '',
    ).trim();
    const startSeconds = Math.max(
      0,
      Math.floor(Number(meta['startSeconds'] ?? meta['start_seconds'] ?? meta['start'] ?? 0) || 0),
    );
    const endSeconds = Math.max(
      startSeconds,
      Math.floor(Number(meta['endSeconds'] ?? meta['end_seconds'] ?? meta['end'] ?? startSeconds) || startSeconds),
    );
    const score = Number(item.score ?? 0) || 0;
    const text = String(
      meta['displayText'] ?? meta['display_text'] ?? item.data ?? meta['text'] ?? '',
    ).trim();

    return {
      id: String(item.id ?? `${videoId}_${startSeconds}`),
      videoId,
      title,
      speaker,
      startSeconds,
      endSeconds,
      score,
      text,
      tier: 'related',
    };
  }
}
