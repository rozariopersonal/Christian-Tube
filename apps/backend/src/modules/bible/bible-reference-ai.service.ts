import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AnalyticsService } from '../analytics/analytics.service';
import { CacheService } from '../cache/cache.service';
import { createHash } from 'crypto';
import { BIBLE_REFERENCE_PROMPT, BIBLE_REFERENCE_PROMPT_VERSION, BIBLE_REFERENCE_RECHECK } from './bible-reference-ai.prompt';
import { BibleReference, parseBibleReferences } from './bible-reference-validation';
import { biblicalNameHint } from './bible-query-names';

@Injectable()
export class BibleReferenceAiService {
  private activeRequests = 0;

  constructor(
    private readonly config: ConfigService,
    @Optional() private readonly analytics?: AnalyticsService,
    @Optional() private readonly cache?: CacheService,
  ) {}

  isEnabled(): boolean {
    return this.config.get<boolean>('bibleAiSearch.enabled') === true &&
      Boolean(this.config.get<string>('geminiApiKey')?.trim());
  }

  get cacheVersion(): string {
    const model = this.config.get<string>('bibleAiSearch.model') || 'gemini-2.5-flash-lite';
    const dataVersion = this.config.get<string>('bibleAiSearch.dataVersion') || '1';
    return `${BIBLE_REFERENCE_PROMPT_VERSION}:${model}:${dataVersion}`;
  }

  /** Null means the provider failed or was unavailable. An empty list is a valid answer. */
  async findReferences(query: string): Promise<BibleReference[] | null> {
    if (!this.isEnabled() || !query.trim() || query.length > 500 || this.activeRequests >= 16) {
      return null;
    }
    if (!this.cache) return this.requestReferences(query);
    const hash = createHash('sha256').update(query.trim().toLowerCase().replace(/\s+/g, ' ')).digest('hex');
    return this.cache.getOrSet(
      'bible-ai',
      `refs:${this.cacheVersion}:${hash}`,
      2592000,
      () => this.requestReferences(query),
      { shouldCache: (refs) => Boolean(refs?.length) },
    );
  }

  private async requestReferences(query: string): Promise<BibleReference[] | null> {
    if (this.activeRequests >= 16) return null;
    const key = this.config.get<string>('geminiApiKey')!.trim();
    const model = this.config.get<string>('bibleAiSearch.model') || 'gemini-2.5-flash-lite';
    const timeout = this.config.get<number>('bibleAiSearch.timeoutMs') || 2500;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const started = Date.now();
    let status = 'error';
    let usage: Record<string, unknown> = {};
    let attempts = 0;
    const nameHint = biblicalNameHint(query);
    this.activeRequests++;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        attempts++;
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: attempt === 0
                ? BIBLE_REFERENCE_PROMPT
                : `${BIBLE_REFERENCE_PROMPT}\n${BIBLE_REFERENCE_RECHECK}` }] },
              contents: [{ role: 'user', parts: [
                { text: query }, ...(nameHint ? [{ text: nameHint }] : []),
              ] }],
              generationConfig: {
                temperature: 0,
                maxOutputTokens: 160,
                responseMimeType: 'application/json',
                ...(model.includes('2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
              },
            }),
          },
        );
        if (!response.ok) {
          status = response.status === 429 ? 'rate_limited' : 'provider_error';
          return null;
        }
        const payload = await response.json() as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          usageMetadata?: Record<string, unknown>;
        };
        for (const field of ['promptTokenCount', 'candidatesTokenCount', 'totalTokenCount']) {
          const value = payload.usageMetadata?.[field];
          if (typeof value === 'number') usage[field] = (Number(usage[field]) || 0) + value;
        }
        const raw = payload.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof raw !== 'string') {
          status = 'invalid_response';
          return null;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw);
        } catch {
          status = 'invalid_json';
          return null;
        }
        if (!Array.isArray(parsed)) {
          status = 'invalid_response';
          return null;
        }
        const refs = parseBibleReferences(parsed);
        if (parsed.length > 0 && refs.length === 0) {
          status = 'invalid_references';
          return null;
        }
        // Recheck an abstention once within the same timeout budget.
        if (!refs.length && attempt === 0 && !controller.signal.aborted) continue;
        status = refs.length ? 'ok' : 'empty';
        return refs;
      }
      return null;
    } catch {
      status = controller.signal.aborted ? 'timeout' : 'error';
      return null;
    } finally {
      clearTimeout(timer);
      this.activeRequests--;
      this.analytics?.recordServerEvent({
        eventType: 'llm_call',
        featureKey: 'bible_search',
        actionName: 'bible_reference_lookup',
        durationMs: Date.now() - started,
        metadata: {
          provider: 'gemini',
          model,
          operation: 'reference_lookup',
          status,
          attempts,
          ...(typeof usage.promptTokenCount === 'number' ? { promptTokens: usage.promptTokenCount } : {}),
          ...(typeof usage.candidatesTokenCount === 'number' ? { completionTokens: usage.candidatesTokenCount } : {}),
          ...(typeof usage.totalTokenCount === 'number' ? { totalTokens: usage.totalTokenCount } : {}),
        },
      });
    }
  }
}
