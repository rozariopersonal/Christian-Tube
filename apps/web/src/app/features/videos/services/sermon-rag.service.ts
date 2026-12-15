import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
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

@Injectable({ providedIn: 'root' })
export class SermonRagService {
  private readonly api = inject(ApiService);

  private vectorUrl: string | null = null;
  private vectorToken: string | null = null;
  private namespace = 'video-chunks';
  private configFetchedAt = 0;

  async searchMoments(query: string, topK = 30): Promise<SermonMoment[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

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
      result?: Array<{
        id?: string;
        score?: number;
        data?: string;
        metadata?: Record<string, unknown>;
      }>;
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

  private mapHit(item: {
    id?: string;
    score?: number;
    data?: string;
    metadata?: Record<string, unknown>;
  }): SermonMoment {
    const meta = item.metadata ?? {};
    const videoId = String(meta['videoId'] ?? meta['video_id'] ?? '').trim();
    const title = String(meta['title'] ?? meta['videoTitle'] ?? 'Sermon').trim();
    const speaker = String(meta['speaker'] ?? meta['channelName'] ?? '').trim();
    const startSeconds = Math.max(
      0,
      Math.floor(Number(meta['startSeconds'] ?? meta['start_seconds'] ?? meta['start'] ?? 0) || 0),
    );
    const endSeconds = Math.max(
      startSeconds,
      Math.floor(Number(meta['endSeconds'] ?? meta['end_seconds'] ?? meta['end'] ?? startSeconds) || startSeconds),
    );
    const score = Number(item.score ?? 0) || 0;
    const text = String(item.data ?? meta['text'] ?? '').trim();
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
