import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { IndexedDbCacheService } from '../../../core/storage/indexed-db-cache.service';
import { BOOK_ABBREVS, BibleVerse } from '../models/bible.model';

type OnlineProvider = 'apiBible' | 'youVersion';

interface OnlineBibleConfig {
  versionId: string;
  provider: OnlineProvider;
  apiBibleId?: string;
  youVersionId?: number;
  fallbackProvider?: OnlineProvider;
}

const API_BIBLE_KEY = '7-rV1sxCwAuLPp4A2jAmQ';
const YOUVERSION_APP_KEY = 'uXc7kDxs9Ay9ClVThpIsSIGHiw2clfTWgSOPgAl1B0V6Z6jM';
const ONLINE_CACHE_REV = 'online-v1';
const RATE_LIMIT_COOLDOWN_MS = 15 * 60 * 1000;
const UNAVAILABLE_COOLDOWN_MS = 5 * 60 * 1000;
const PROBE_COOLDOWN_MS = 2 * 60 * 1000;
const MAX_RETRY_AFTER_MS = 24 * 60 * 60 * 1000;

export interface OnlineBibleUnavailableState {
  reason: 'rateLimited' | 'accessUnavailable' | 'temporarilyUnavailable';
  retryAt: number;
}

const ONLINE_CONFIGS: Record<string, OnlineBibleConfig> = {
  nasb: {
    versionId: 'nasb',
    provider: 'apiBible',
    apiBibleId: 'b8ee27bcd1cae43a-01',
    youVersionId: 100,
    fallbackProvider: 'youVersion',
  },
  nlt: {
    versionId: 'nlt',
    provider: 'apiBible',
    apiBibleId: 'd6e14a625393b4da-01',
  },
  msg: {
    versionId: 'msg',
    provider: 'apiBible',
    apiBibleId: '6f11a7de016f942e-01',
  },
  niv: {
    versionId: 'niv',
    provider: 'youVersion',
    youVersionId: 111,
  },
  amp: {
    versionId: 'amp',
    provider: 'youVersion',
    youVersionId: 1588,
  },
  hin_hcv: {
    versionId: 'hin_hcv',
    provider: 'apiBible',
    apiBibleId: '2133003bb8b5e62b-01',
  },
  tam_tcv: {
    versionId: 'tam_tcv',
    provider: 'apiBible',
    apiBibleId: '032ec262506b719f-01',
  },
  tel_tcv: {
    versionId: 'tel_tcv',
    provider: 'apiBible',
    apiBibleId: '81d6933d39d343f8-03',
  },
  mal_mcv: {
    versionId: 'mal_mcv',
    provider: 'apiBible',
    apiBibleId: 'de295e9ba65f6d0f-01',
  },
  kan_kcv: {
    versionId: 'kan_kcv',
    provider: 'apiBible',
    apiBibleId: '08389f036844c2de-01',
  },
  ben_bcv: {
    versionId: 'ben_bcv',
    provider: 'apiBible',
    apiBibleId: 'efd8a351a07d4264-01',
  },
  mar_mcv: {
    versionId: 'mar_mcv',
    provider: 'apiBible',
    apiBibleId: '1c825c8591183bb0-01',
  },
  pan_pcv: {
    versionId: 'pan_pcv',
    provider: 'apiBible',
    apiBibleId: '38de522697cd8943-01',
  },
  urd_ucv: {
    versionId: 'urd_ucv',
    provider: 'apiBible',
    apiBibleId: 'eecbca904435fce9-01',
  },
  guj_irv: {
    versionId: 'guj_irv',
    provider: 'apiBible',
    apiBibleId: 'a3644a98420c2703-01',
  },
  asm_irv: {
    versionId: 'asm_irv',
    provider: 'apiBible',
    apiBibleId: 'd199679f805f5b29-01',
  },
};

@Injectable({ providedIn: 'root' })
export class OnlineBibleService {
  private readonly http = inject(HttpClient);
  private readonly idb = inject(IndexedDbCacheService);
  private readonly memoryCache = new Map<string, BibleVerse[]>();
  private readonly inFlight = new Map<string, Promise<BibleVerse[]>>();
  readonly unavailableVersions = signal<Readonly<Record<string, OnlineBibleUnavailableState>>>({});
  private readonly unavailableTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly providerFailures = new Map<OnlineProvider, OnlineBibleUnavailableState>();
  private lastProbeAt = 0;
  private probeInFlight: Promise<void> | null = null;
  nowProvider: () => number = () => Date.now();

  isUnavailable(versionId: string): boolean {
    const key = versionId.toLowerCase();
    const state = this.unavailableVersions()[key];
    if (!state) return false;
    if (state.retryAt <= this.nowProvider()) {
      queueMicrotask(() => this.clearUnavailable(key));
      return false;
    }
    return true;
  }

  unavailableLabel(versionId: string): string | null {
    if (!this.isUnavailable(versionId)) return null;
    const reason = this.unavailableVersions()[versionId.toLowerCase()]?.reason;
    if (reason === 'rateLimited') return 'API limit reached';
    if (reason === 'accessUnavailable') return 'Access unavailable';
    return 'Temporarily unavailable';
  }

  /** Lets the Bible service clear an API failure when a CDN copy loads. */
  clearUnavailable(versionId: string): void {
    const key = versionId.toLowerCase();
    const timer = this.unavailableTimers.get(key);
    if (timer) clearTimeout(timer);
    this.unavailableTimers.delete(key);
    const config = ONLINE_CONFIGS[key];
    if (config) {
      this.providerFailures.delete(config.provider);
      if (config.fallbackProvider) {
        this.providerFailures.delete(config.fallbackProvider);
      }
    }
    if (!(key in this.unavailableVersions())) return;
    const next = { ...this.unavailableVersions() };
    delete next[key];
    this.unavailableVersions.set(next);
  }

  /**
   * Proactively checks online Bible providers once per cooldown window so
   * rate-limited / inaccessible versions are disabled before selection.
   */
  async ensureAvailabilityChecked(force = false): Promise<void> {
    if (this.probeInFlight) return this.probeInFlight;
    const now = this.nowProvider();
    if (!force && this.lastProbeAt > 0 && now - this.lastProbeAt < PROBE_COOLDOWN_MS) {
      return;
    }
    this.lastProbeAt = now;
    const req = this.probeProviders().finally(() => {
      this.probeInFlight = null;
    });
    this.probeInFlight = req;
    return req;
  }

  private async probeProviders(): Promise<void> {
    const tasks: Array<Promise<void>> = [];
    const now = this.nowProvider();

    const apiState = this.providerFailures.get('apiBible');
    if (!apiState || apiState.retryAt <= now) {
      tasks.push(this.probeSingleProvider('apiBible', ONLINE_CONFIGS['msg']));
    }

    const yvState = this.providerFailures.get('youVersion');
    if (!yvState || yvState.retryAt <= now) {
      tasks.push(this.probeSingleProvider('youVersion', ONLINE_CONFIGS['niv']));
    }

    await Promise.allSettled(tasks);
  }

  private async probeSingleProvider(
    provider: OnlineProvider,
    sampleConfig: OnlineBibleConfig | undefined,
  ): Promise<void> {
    if (!sampleConfig) return;
    try {
      await this.fetchWithProvider(provider, sampleConfig, 'PSA', 117, 5000);
      this.clearProviderFailure(provider);
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      // Ignore network aborts/offline (status 0) during background probing.
      if (!status) return;
      const reason = this.failureReason(err);
      if (reason === 'rateLimited' || reason === 'accessUnavailable') {
        this.markProviderUnavailable(provider, reason, this.parseRetryAfterMs(err));
      }
    }
  }

  private markProviderUnavailable(
    provider: OnlineProvider,
    reason: OnlineBibleUnavailableState['reason'],
    cooldownMs?: number | null,
  ): void {
    const now = this.nowProvider();
    const duration =
      cooldownMs ??
      (reason === 'rateLimited' ? RATE_LIMIT_COOLDOWN_MS : UNAVAILABLE_COOLDOWN_MS);
    this.providerFailures.set(provider, { reason, retryAt: now + duration });
    this.syncProviderFailuresToVersions();
  }

  private clearProviderFailure(provider: OnlineProvider): void {
    if (!this.providerFailures.delete(provider)) return;
    const now = this.nowProvider();
    for (const config of Object.values(ONLINE_CONFIGS)) {
      const providers = [
        config.provider,
        ...(config.fallbackProvider ? [config.fallbackProvider] : []),
      ];
      if (!providers.includes(provider)) continue;
      const hasHealthyProvider = providers.some((p) => {
        const state = this.providerFailures.get(p);
        return !state || state.retryAt <= now;
      });
      if (hasHealthyProvider && config.versionId in this.unavailableVersions()) {
        const timer = this.unavailableTimers.get(config.versionId);
        if (timer) clearTimeout(timer);
        this.unavailableTimers.delete(config.versionId);
        const next = { ...this.unavailableVersions() };
        delete next[config.versionId];
        this.unavailableVersions.set(next);
      }
    }
  }

  private syncProviderFailuresToVersions(): void {
    const now = this.nowProvider();
    for (const config of Object.values(ONLINE_CONFIGS)) {
      const providers = [
        config.provider,
        ...(config.fallbackProvider ? [config.fallbackProvider] : []),
      ];
      const activeStates = providers
        .map((p) => this.providerFailures.get(p))
        .filter((s): s is OnlineBibleUnavailableState => !!s && s.retryAt > now);
      if (activeStates.length !== providers.length) continue;

      let combinedReason: OnlineBibleUnavailableState['reason'] = 'temporarilyUnavailable';
      let minRetryAt = activeStates[0].retryAt;
      for (const state of activeStates) {
        if (state.retryAt < minRetryAt) minRetryAt = state.retryAt;
        if (
          state.reason === 'rateLimited' ||
          (state.reason === 'accessUnavailable' && combinedReason === 'temporarilyUnavailable')
        ) {
          combinedReason = state.reason;
        }
      }
      this.markUnavailable(
        config.versionId,
        combinedReason,
        Math.max(1000, minRetryAt - now),
      );
    }
  }

  private markUnavailable(
    versionId: string,
    reason: OnlineBibleUnavailableState['reason'],
    cooldownMs?: number | null,
  ): void {
    const key = versionId.toLowerCase();
    const timer = this.unavailableTimers.get(key);
    if (timer) clearTimeout(timer);
    const duration =
      cooldownMs ??
      (reason === 'rateLimited' ? RATE_LIMIT_COOLDOWN_MS : UNAVAILABLE_COOLDOWN_MS);
    const retryAt = this.nowProvider() + duration;
    this.unavailableVersions.update((current) => ({
      ...current,
      [key]: { reason, retryAt },
    }));
    this.unavailableTimers.set(key, setTimeout(() => this.clearUnavailable(key), duration));
  }

  private extractErrorMessage(error: unknown): string | null {
    if (!error || typeof error !== 'object') return null;
    const errObj = error as { error?: unknown; message?: unknown };
    const body = errObj.error;
    if (typeof body === 'string' && body.trim()) return body;
    if (body && typeof body === 'object') {
      const rec = body as Record<string, unknown>;
      for (const key of ['message', 'error', 'detail']) {
        if (typeof rec[key] === 'string' && (rec[key] as string).trim()) {
          return rec[key] as string;
        }
      }
      const fault = rec['fault'];
      if (fault && typeof fault === 'object' && typeof (fault as Record<string, unknown>)['faultstring'] === 'string') {
        return (fault as Record<string, unknown>)['faultstring'] as string;
      }
    }
    return typeof errObj.message === 'string' ? errObj.message : null;
  }

  private parseRetryAfterMs(error: unknown): number | null {
    if (!error || typeof error !== 'object') return null;
    const headers = (error as { headers?: { get?: (name: string) => string | null } }).headers;
    const raw = headers?.get?.('retry-after')?.trim();
    if (!raw) return null;
    if (/^\d+$/.test(raw)) {
      const seconds = Number.parseInt(raw, 10);
      if (seconds <= 0) return null;
      return Math.min(Math.max(seconds * 1000, 1000), MAX_RETRY_AFTER_MS);
    }
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) return null;
    const diff = parsed - this.nowProvider();
    if (diff <= 0) return null;
    return Math.min(diff, MAX_RETRY_AFTER_MS);
  }

  private failureReason(error: unknown): OnlineBibleUnavailableState['reason'] {
    const status = (error as { status?: number } | null)?.status;
    const msg = this.extractErrorMessage(error);
    if (
      status === 429 ||
      (msg &&
        /rate\s*limit|too\s*many\s*requests|quota\s*(exceeded|exhausted|limit)|limit\s*exceeded/i.test(
          msg,
        ))
    ) {
      return 'rateLimited';
    }
    if (status === 401 || status === 403) return 'accessUnavailable';
    return 'temporarilyUnavailable';
  }

  isOnlineVersion(versionId: string): boolean {
    return versionId.toLowerCase() in ONLINE_CONFIGS;
  }

  async fetchChapter(
    versionId: string,
    bookNumber: number,
    chapter: number,
  ): Promise<BibleVerse[]> {
    const clean = versionId.toLowerCase();
    const config = ONLINE_CONFIGS[clean];
    if (!config) {
      throw new Error(`No online Bible config for ${versionId}`);
    }

    const cacheKey = `online_bible/${clean}/${bookNumber}/${chapter}`;
    const mem = this.memoryCache.get(cacheKey);
    if (mem && mem.length > 0) {
      return mem;
    }

    const existing = this.inFlight.get(cacheKey);
    if (existing) return existing;

    const req = this.loadChapter(config, cacheKey, bookNumber, chapter).finally(
      () => this.inFlight.delete(cacheKey),
    );
    this.inFlight.set(cacheKey, req);
    return req;
  }

  private async loadChapter(
    config: OnlineBibleConfig,
    cacheKey: string,
    bookNumber: number,
    chapter: number,
  ): Promise<BibleVerse[]> {
    const cached = await this.idb.get<BibleVerse[]>(cacheKey, ONLINE_CACHE_REV);
    if (cached && cached.length > 0) {
      this.memoryCache.set(cacheKey, cached);
      return cached;
    }

    if (this.isUnavailable(config.versionId)) {
      throw new Error(
        this.unavailableLabel(config.versionId) ??
          `Online Bible ${config.versionId} is unavailable`,
      );
    }

    const usfm = BOOK_ABBREVS[bookNumber];
    if (!usfm) {
      throw new Error(`Invalid book number: ${bookNumber}`);
    }

    const providers = [
      config.provider,
      ...(config.fallbackProvider ? [config.fallbackProvider] : []),
    ];
    let lastError: unknown;
    let finalReason: OnlineBibleUnavailableState['reason'] = 'temporarilyUnavailable';
    let finalCooldownMs: number | null = null;
    for (const provider of providers) {
      try {
        const verses = await this.fetchWithProvider(provider, config, usfm, chapter);
        if (verses.length === 0) {
          lastError = new Error(`Empty response from online provider for ${usfm} ${chapter}`);
          continue;
        }
        this.clearUnavailable(config.versionId);
        this.memoryCache.set(cacheKey, verses);
        void this.idb.set(cacheKey, verses, ONLINE_CACHE_REV);
        return verses;
      } catch (err) {
        lastError = err;
        const reason = this.failureReason(err);
        const retryAfter = this.parseRetryAfterMs(err);
        if (reason === 'rateLimited' || reason === 'accessUnavailable') {
          this.markProviderUnavailable(provider, reason, retryAfter);
        }
        if (reason === 'rateLimited' || (reason === 'accessUnavailable' && finalReason === 'temporarilyUnavailable')) {
          finalReason = reason;
          finalCooldownMs = retryAfter;
        } else if (reason === finalReason && retryAfter != null) {
          finalCooldownMs ??= retryAfter;
        }
      }
    }

    this.markUnavailable(config.versionId, finalReason, finalCooldownMs);
    throw lastError ?? new Error(`Online provider unavailable for ${config.versionId}`);
  }

  private async fetchWithProvider(
    provider: OnlineProvider,
    config: OnlineBibleConfig,
    usfm: string,
    chapter: number,
    timeoutMs = 10000,
  ): Promise<BibleVerse[]> {
    if (provider === 'apiBible') {
      return this.fetchApiBible(config, usfm, chapter, timeoutMs);
    }
    return this.fetchYouVersion(config, usfm, chapter, timeoutMs);
  }

  private async fetchApiBible(
    config: OnlineBibleConfig,
    usfm: string,
    chapter: number,
    timeoutMs = 10000,
  ): Promise<BibleVerse[]> {
    if (!config.apiBibleId) return [];
    const url =
      `https://api.scripture.api.bible/v1/bibles/${config.apiBibleId}/chapters/${usfm}.${chapter}` +
      `?content-type=json&include-notes=false&include-titles=false` +
      `&include-chapter-numbers=false&include-verse-numbers=true&include-verse-spans=true`;

    const res = await firstValueFrom(
      this.http
        .get<{ data?: { content?: unknown[] } }>(url, {
          headers: new HttpHeaders({ 'api-key': API_BIBLE_KEY }),
        })
        .pipe(timeout(timeoutMs)),
    );

    const content = res?.data?.content;
    if (!Array.isArray(content)) return [];

    const rawVerses = new Map<string, string>();
    let currentKey: string | null = null;

    const walk = (node: unknown): void => {
      if (!node || typeof node !== 'object') return;
      const obj = node as Record<string, unknown>;
      const name = typeof obj['name'] === 'string' ? obj['name'] : null;
      const attrs =
        obj['attrs'] && typeof obj['attrs'] === 'object'
          ? (obj['attrs'] as Record<string, unknown>)
          : null;

      if (name === 'verse' && attrs) {
        const numAttr = attrs['number'] ?? attrs['sid'];
        if (numAttr != null) {
          currentKey = String(numAttr).trim();
          if (!rawVerses.has(currentKey)) {
            rawVerses.set(currentKey, '');
          }
          return;
        }
      }

      if (obj['type'] === 'text' && typeof obj['text'] === 'string' && currentKey) {
        rawVerses.set(currentKey, (rawVerses.get(currentKey) ?? '') + obj['text']);
      }

      if (Array.isArray(obj['items'])) {
        for (const child of obj['items']) {
          walk(child);
        }
      }
    };

    for (const node of content) {
      walk(node);
    }

    return this.normalizeVerseMap(rawVerses);
  }

  private async fetchYouVersion(
    config: OnlineBibleConfig,
    usfm: string,
    chapter: number,
    timeoutMs = 10000,
  ): Promise<BibleVerse[]> {
    if (!config.youVersionId) return [];
    const url = `https://api.youversion.com/v1/bibles/${config.youVersionId}/passages/${usfm}.${chapter}?format=html`;

    const res = await firstValueFrom(
      this.http
        .get<{ content?: string }>(url, {
          headers: new HttpHeaders({ 'X-YVP-App-Key': YOUVERSION_APP_KEY }),
        })
        .pipe(timeout(timeoutMs)),
    );

    const html = res?.content;
    if (!html || typeof DOMParser === 'undefined') return [];

    const doc = new DOMParser().parseFromString(html, 'text/html');
    const rawVerses = new Map<string, string>();
    let currentKey: string | null = null;

    const walkDom = (node: Node): void => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        if (el.classList.contains('yv-vlbl')) {
          return;
        }
        if (el.classList.contains('yv-v')) {
          const vAttr = el.getAttribute('v');
          if (vAttr) {
            currentKey = vAttr.trim();
            if (!rawVerses.has(currentKey)) {
              rawVerses.set(currentKey, '');
            }
          }
        }
      } else if (node.nodeType === Node.TEXT_NODE && currentKey) {
        rawVerses.set(
          currentKey,
          (rawVerses.get(currentKey) ?? '') + (node.textContent ?? ''),
        );
      }

      for (const child of Array.from(node.childNodes)) {
        walkDom(child);
      }
    };

    walkDom(doc.body);
    return this.normalizeVerseMap(rawVerses);
  }

  private normalizeVerseMap(rawVerses: Map<string, string>): BibleVerse[] {
    const map = new Map<number, BibleVerse>();
    for (const [key, rawText] of rawVerses.entries()) {
      const text = rawText.replace(/\s+/g, ' ').trim();
      if (!text) continue;

      const spanMatch = key.match(/(\d+)\s*[-–]\s*(\d+)/);
      if (spanMatch) {
        const start = Number.parseInt(spanMatch[1], 10) || 1;
        map.set(start, { verse: start, text });
      } else {
        const singleMatch = key.match(/(\d+)$/);
        if (singleMatch) {
          const v = Number.parseInt(singleMatch[1], 10) || 1;
          map.set(v, { verse: v, text });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.verse - b.verse);
  }
}
