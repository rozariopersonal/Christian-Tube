import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';

export type MomentMatchTier = 'best' | 'strong' | 'related';

export interface SermonMoment {
  id: string;
  videoId: string;
  title: string;
  speaker: string;
  startSeconds: number;
  endSeconds: number;
  score: number;
  text: string;
  tier: MomentMatchTier;
}

interface SermonRagConfigResponse {
  upstashVector?: {
    restUrl?: string;
    readOnlyToken?: string;
    namespace?: string;
  };
}

interface RawVectorHit {
  id?: string;
  score?: number;
  data?: string;
  metadata?: Record<string, unknown>;
}

@Injectable({ providedIn: 'root' })
export class SermonRagService {
  private readonly api = inject(ApiService);

  private vectorUrl: string | null = null;
  private vectorToken: string | null = null;
  private namespace = 'video-chunks';
  private configFetchedAt = 0;

  async searchMoments(query: string, topK = 20): Promise<SermonMoment[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    // Prefer the backend /api/sermon-rag/search proxy so browser CORS/CSP and
    // missing client readOnlyToken config never break web moment search.
    try {
      const res = await firstValueFrom(
        this.api.post<{ results?: RawVectorHit[] }>('/api/sermon-rag/search', {
          query: trimmed,
          topK: Math.max(1, Math.min(20, Math.floor(topK))),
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

  async captionedMoments(results: SermonMoment[]): Promise<SermonMoment[]> {
    // Use rank for the AI handoff only; leave the search cards untouched.
    const ranked = results
      .filter(({ videoId, score }) => /^[A-Za-z0-9_-]{11}$/.test(videoId) && score > 0)
      .sort((a, b) => b.score - a.score);
    if (ranked.length === 0) return [];
    // Match the mobile ranker's relative weak-tail cut-off despite provider
    // score scales differing. Only existing relevant hits fill a vacant slot.
    const eligible = ranked.filter(({ score }) => score >= ranked[0].score * 0.25);
    const videoIds = [...new Set(eligible.map(({ videoId }) => videoId))].slice(0, 50);
    const { captionsById } = await firstValueFrom(
      this.api.post<{ captionsById: Record<string, boolean | null> }>(
        '/api/videos/caption-status', { videoIds },
      ).pipe(timeout(8000)),
    );
    if (!captionsById || typeof captionsById !== 'object' || Array.isArray(captionsById)) {
      throw new Error('Invalid caption status');
    }
    const checked = new Set(videoIds);
    return eligible.filter(({ videoId }) => checked.has(videoId) && captionsById[videoId] === true);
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
        topK,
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

  private async ensureConfigured(): Promise<void> {
    const now = Date.now();
    if (
      this.vectorUrl &&
      this.vectorToken &&
      now - this.configFetchedAt < 12 * 60 * 60 * 1000
    ) {
      return;
    }

    const data = await firstValueFrom(
      this.api.get<SermonRagConfigResponse>('/api/sermon-rag/config'),
    );
    const vector = data.upstashVector;
    const restUrl = (vector?.restUrl ?? '').trim().replace(/\/+$/, '');
    const token = (vector?.readOnlyToken ?? '').trim();
    if (!restUrl || !token) {
      throw new Error('Moment search is not configured.');
    }

    this.vectorUrl = restUrl;
    this.vectorToken = token;
    this.namespace = (vector?.namespace ?? 'video-chunks').trim() || 'video-chunks';
    this.configFetchedAt = now;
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
    const tier: MomentMatchTier =
      score >= 0.78 ? 'best' : score >= 0.68 ? 'strong' : 'related';

    return {
      id: String(item.id ?? `${videoId}_${startSeconds}`),
      videoId,
      title,
      speaker,
      startSeconds,
      endSeconds,
      score,
      text,
      tier,
    };
  }
}
