import { Injectable } from '@angular/core';

export interface QueryExpandOptions {
  apiKey?: string | null;
  model?: string | null;
  timeoutMs?: number;
}

const SYSTEM_PROMPT =
  "You expand a user's search query for Christian sermon transcripts into " +
  'spoken sermon phrases and Bible references.\n' +
  'Output 25-45 words of natural phrases, verses, and concepts a preacher ' +
  'actually speaks when teaching on this topic (e.g. for "sermon on the ' +
  'mount": "Matthew 5 6 7 Beatitudes blessed are the poor in spirit meek ' +
  'peacemakers salt of the earth light of the world turn the other cheek ' +
  "love your enemies Lord's Prayer do not judge narrow gate\").\n\n" +
  'Rules:\n' +
  '- Output ONLY the search words/phrases. No meta-words ("sermon", ' +
  '"exploring", "message about"), no labels, no quotes.\n' +
  '- If the query is an exact Bible reference ("John 3:16"), a person\'s ' +
  'name, or gibberish ("asdfghjkl"), return it UNCHANGED.';

export const QUERY_EXPANDER_FALLBACK_MODELS: readonly string[] = [
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
];

const DEFAULT_TIMEOUT_MS = 3500;
const MAX_CACHE_ENTRIES = 50;
const MAX_QUERY_LENGTH = 120;

/**
 * Expands short or conceptual sermon search queries into natural spoken
 * sermon phrases and biblical references using Gemini when an API key is
 * configured. Gracefully returns the raw query unchanged when unavailable,
 * skipped, timed out, or errored.
 */
@Injectable({ providedIn: 'root' })
export class QueryExpanderService {
  private readonly cache = new Map<string, string>();

  async expand(query: string, opts: QueryExpandOptions = {}): Promise<string> {
    const trimmed = query.trim();
    const key = (opts.apiKey ?? '').trim();
    const rawModel = (opts.model ?? '').trim();
    const resolvedModel = rawModel || QUERY_EXPANDER_FALLBACK_MODELS[0];

    if (!trimmed || !key || trimmed.length >= MAX_QUERY_LENGTH) {
      return trimmed;
    }

    const cacheKey = `${rawModel}::${trimmed.toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    const candidates = [
      resolvedModel,
      ...QUERY_EXPANDER_FALLBACK_MODELS.filter((m) => m !== resolvedModel),
    ];
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    for (const candidate of candidates) {
      const expanded = await this.tryExpand(trimmed, key, candidate, timeoutMs);
      if (expanded) {
        this.putCache(cacheKey, expanded);
        return expanded;
      }
    }

    return trimmed;
  }

  private async tryExpand(
    trimmed: string,
    key: string,
    model: string,
    timeoutMs: number,
  ): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.1,
        maxOutputTokens: 90,
      };
      if (model.includes('2.5')) {
        generationConfig['thinkingConfig'] = { thinkingBudget: 0 };
      }

      const url =
        `https://generativelanguage.googleapis.com/v1beta/models/` +
        `${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEM_PROMPT }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: trimmed }],
            },
          ],
          generationConfig,
        }),
      });

      if (!response.ok) return null;

      const data = (await response.json()) as {
        candidates?: {
          content?: {
            parts?: { text?: string }[];
          };
        }[];
      };
      const text = (data.candidates?.[0]?.content?.parts?.[0]?.text ?? '').trim();
      return text.length > 0 ? text : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private putCache(key: string, value: string): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }
    this.cache.set(key, value);
  }
}
