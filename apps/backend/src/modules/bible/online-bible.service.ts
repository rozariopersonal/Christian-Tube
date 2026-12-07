import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError } from 'axios';
import { Prisma } from '@prisma/client';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { getBibleBookMeta } from './bible-books';

export type OnlineProvider = 'youversion' | 'apibible';

export interface OnlineBibleVerse {
  version_id: string;
  book_name: string;
  book_number: number;
  chapter: number;
  verse: number;
  verse_end?: number;
  verse_span?: string;
  text: string;
}

export interface OnlineBibleChapterResponse {
  versionId: string;
  bookNumber: number;
  chapter: number;
  provider: OnlineProvider;
  verses: OnlineBibleVerse[];
}

export interface OnlineBibleRateLimitExceptionPayload {
  statusCode: number;
  message: string;
  retryAfterSec: number;
}

interface OnlineVersionConfig {
  versionId: string;
  provider: OnlineProvider;
  youVersionId?: number;
  apiBibleId?: string;
  fallbackProvider?: OnlineProvider;
}

interface ProviderCooldownState {
  reason: 'rate_limited' | 'unavailable';
  retryAt: number;
  message: string;
}

const ONLINE_CHAPTER_CACHE_TTL_SEC = 604_800; // 7 days in Upstash Redis
const UPSTREAM_TIMEOUT_MS = 12_000;
const RATE_LIMIT_COOLDOWN_MS = 15 * 60 * 1000;
const TRANSIENT_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_RETRY_AFTER_SEC = 24 * 60 * 60;

const VERSION_CONFIGS: Record<string, OnlineVersionConfig> = {
  // YouVersion primary
  NIV: { versionId: 'NIV', provider: 'youversion', youVersionId: 111 },
  AMP: { versionId: 'AMP', provider: 'youversion', youVersionId: 1588 },
  NASB: {
    versionId: 'NASB',
    provider: 'youversion',
    youVersionId: 100,
    apiBibleId: 'b8ee27bcd1cae43a-01',
    fallbackProvider: 'apibible',
  },
  HIN_HCV: { versionId: 'HIN_HCV', provider: 'youversion', youVersionId: 1628 },
  TAM_TCV: { versionId: 'TAM_TCV', provider: 'youversion', youVersionId: 2730 },
  MAL_MCV: { versionId: 'MAL_MCV', provider: 'youversion', youVersionId: 2431 },
  BEN_BCV: { versionId: 'BEN_BCV', provider: 'youversion', youVersionId: 2412 },
  GUJ_IRV: { versionId: 'GUJ_IRV', provider: 'youversion', youVersionId: 1911 },
  ASM_IRV: { versionId: 'ASM_IRV', provider: 'youversion', youVersionId: 1979 },

  // API.Bible primary (versions not on YouVersion with current key)
  NLT: { versionId: 'NLT', provider: 'apibible', apiBibleId: 'd6e14a625393b4da-01' },
  MSG: { versionId: 'MSG', provider: 'apibible', apiBibleId: '6f11a7de016f942e-01' },
  TEL_TCV: { versionId: 'TEL_TCV', provider: 'apibible', apiBibleId: '81d6933d39d343f8-03' },
  KAN_KCV: { versionId: 'KAN_KCV', provider: 'apibible', apiBibleId: '08389f036844c2de-01' },
  MAR_MCV: { versionId: 'MAR_MCV', provider: 'apibible', apiBibleId: '1c825c8591183bb0-01' },
  PAN_PCV: { versionId: 'PAN_PCV', provider: 'apibible', apiBibleId: '38de522697cd8943-01' },
  URD_UCV: { versionId: 'URD_UCV', provider: 'apibible', apiBibleId: 'eecbca904435fce9-01' },
};

const HTML_NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ldquo: '\u201c',
  rdquo: '\u201d',
  lsquo: '\u2018',
  rsquo: '\u2019',
  mdash: '\u2014',
  ndash: '\u2013',
  hellip: '\u2026',
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return HTML_NAMED_ENTITIES[entity.toLowerCase()] ?? full;
  });
}

@Injectable()
export class OnlineBibleService {
  private readonly logger = new Logger(OnlineBibleService.name);
  private readonly inflight = new Map<string, Promise<OnlineBibleChapterResponse>>();
  private readonly providerCooldowns = new Map<OnlineProvider, ProviderCooldownState>();
  private readonly youVersionAppKey: string;
  private readonly apiBibleKey: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @Optional() private readonly cacheService?: CacheService,
  ) {
    this.youVersionAppKey = (
      this.configService.get<string>('youVersionAppKey') ||
      process.env.YOUVERSION_APP_KEY ||
      ''
    ).trim();
    this.apiBibleKey = (
      this.configService.get<string>('apiBibleKey') ||
      process.env.API_BIBLE_KEY ||
      ''
    ).trim();
  }

  async getChapter(
    rawVersionId: string,
    bookNumber: number,
    chapter: number,
  ): Promise<OnlineBibleChapterResponse> {
    const versionId = (rawVersionId || '').trim().toUpperCase();
    const config = VERSION_CONFIGS[versionId];
    if (!config) {
      throw new NotFoundException(`Unknown online Bible version: ${rawVersionId}`);
    }

    const bookMeta = getBibleBookMeta(bookNumber);
    if (!bookMeta) {
      throw new BadRequestException(`bookNumber must be between 1 and 66`);
    }
    if (!Number.isInteger(chapter) || chapter < 1) {
      throw new BadRequestException(`chapter must be >= 1`);
    }

    const cacheKey = `${versionId}:${bookNumber}:${chapter}`;
    if (this.cacheService?.isEnabled()) {
      return this.cacheService.getOrSet<OnlineBibleChapterResponse>(
        'online_bible',
        cacheKey,
        ONLINE_CHAPTER_CACHE_TTL_SEC,
        () => this.loadFromDbOrUpstream(config, bookMeta.usfm, bookMeta.englishName, bookNumber, chapter),
        { shouldCache: (res) => Array.isArray(res.verses) && res.verses.length > 0 },
      );
    }

    return this.loadFromDbOrUpstream(config, bookMeta.usfm, bookMeta.englishName, bookNumber, chapter);
  }

  async getOnlineStatus() {
    const cachedChaptersCount = await this.prisma.onlineBibleChapter.count();
    return {
      providers: {
        youversion: this.formatProviderStatus('youversion', this.youVersionAppKey.length > 0),
        apibible: this.formatProviderStatus('apibible', this.apiBibleKey.length > 0),
      },
      cachedChaptersCount,
    };
  }

  private formatProviderStatus(provider: OnlineProvider, configured: boolean) {
    const state = this.getActiveCooldown(provider);
    if (!state) {
      return { configured, inCooldown: false, reason: null, retryAfterSec: 0 };
    }
    const retryAfterSec = Math.max(1, Math.ceil((state.retryAt - Date.now()) / 1000));
    return {
      configured,
      inCooldown: true,
      reason: state.reason,
      retryAfterSec,
    };
  }

  private async loadFromDbOrUpstream(
    config: OnlineVersionConfig,
    bookUsfm: string,
    bookName: string,
    bookNumber: number,
    chapter: number,
  ): Promise<OnlineBibleChapterResponse> {
    const existing = await this.prisma.onlineBibleChapter.findUnique({
      where: {
        versionId_bookNumber_chapter: {
          versionId: config.versionId,
          bookNumber,
          chapter,
        },
      },
    });

    if (existing && Array.isArray(existing.verses) && existing.verses.length > 0) {
      return {
        versionId: config.versionId,
        bookNumber,
        chapter,
        provider: existing.provider as OnlineProvider,
        verses: existing.verses as unknown as OnlineBibleVerse[],
      };
    }

    const inflightKey = `${config.versionId}:${bookNumber}:${chapter}`;
    const pending = this.inflight.get(inflightKey);
    if (pending) {
      return pending;
    }

    const promise = this.fetchAndPersist(config, bookUsfm, bookName, bookNumber, chapter).finally(
      () => {
        this.inflight.delete(inflightKey);
      },
    );
    this.inflight.set(inflightKey, promise);
    return promise;
  }

  private async fetchAndPersist(
    config: OnlineVersionConfig,
    bookUsfm: string,
    bookName: string,
    bookNumber: number,
    chapter: number,
  ): Promise<OnlineBibleChapterResponse> {
    const providers: OnlineProvider[] = [config.provider];
    if (config.fallbackProvider && config.fallbackProvider !== config.provider) {
      providers.push(config.fallbackProvider);
    }

    let rateLimitError: { message: string; retryAfterSec: number } | null = null;
    let notFound = false;
    let lastErrorMessage = 'Online Bible provider temporarily unavailable';

    for (const provider of providers) {
      if (!this.hasProviderKey(provider)) {
        lastErrorMessage = `Missing API key for ${provider}`;
        continue;
      }

      const cooldown = this.getActiveCooldown(provider);
      if (cooldown) {
        if (cooldown.reason === 'rate_limited') {
          const retryAfterSec = Math.max(1, Math.ceil((cooldown.retryAt - Date.now()) / 1000));
          rateLimitError = { message: cooldown.message, retryAfterSec };
        } else {
          lastErrorMessage = cooldown.message;
        }
        continue;
      }

      try {
        const verses =
          provider === 'youversion'
            ? await this.fetchYouVersion(config, bookUsfm, bookName, bookNumber, chapter)
            : await this.fetchApiBible(config, bookUsfm, bookName, bookNumber, chapter);

        if (verses.length === 0) {
          notFound = true;
          continue;
        }

        this.providerCooldowns.delete(provider);
        await this.prisma.onlineBibleChapter.upsert({
          where: {
            versionId_bookNumber_chapter: {
              versionId: config.versionId,
              bookNumber,
              chapter,
            },
          },
          create: {
            versionId: config.versionId,
            bookNumber,
            chapter,
            provider,
            verses: verses as unknown as Prisma.InputJsonValue,
          },
          update: {
            provider,
            verses: verses as unknown as Prisma.InputJsonValue,
          },
        });

        return {
          versionId: config.versionId,
          bookNumber,
          chapter,
          provider,
          verses,
        };
      } catch (err) {
        const classified = this.classifyUpstreamError(provider, err);
        if (classified.type === 'not_found') {
          notFound = true;
          continue;
        }
        if (classified.type === 'rate_limited') {
          this.setCooldown(provider, 'rate_limited', classified.retryAfterSec * 1000, classified.message);
          rateLimitError = { message: classified.message, retryAfterSec: classified.retryAfterSec };
          continue;
        }
        this.setCooldown(provider, 'unavailable', TRANSIENT_COOLDOWN_MS, classified.message);
        lastErrorMessage = classified.message;
      }
    }

    if (rateLimitError) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: rateLimitError.message,
          retryAfterSec: rateLimitError.retryAfterSec,
        } satisfies OnlineBibleRateLimitExceptionPayload,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (notFound) {
      throw new NotFoundException(
        `Chapter not found for ${config.versionId} ${bookUsfm} ${chapter}`,
      );
    }

    throw new HttpException(lastErrorMessage, HttpStatus.SERVICE_UNAVAILABLE);
  }

  private hasProviderKey(provider: OnlineProvider): boolean {
    return provider === 'youversion'
      ? this.youVersionAppKey.length > 0
      : this.apiBibleKey.length > 0;
  }

  private getActiveCooldown(provider: OnlineProvider): ProviderCooldownState | null {
    const state = this.providerCooldowns.get(provider);
    if (!state) return null;
    if (Date.now() >= state.retryAt) {
      this.providerCooldowns.delete(provider);
      return null;
    }
    return state;
  }

  private setCooldown(
    provider: OnlineProvider,
    reason: 'rate_limited' | 'unavailable',
    durationMs: number,
    message: string,
  ) {
    this.providerCooldowns.set(provider, {
      reason,
      retryAt: Date.now() + durationMs,
      message,
    });
  }

  private classifyUpstreamError(
    provider: OnlineProvider,
    err: unknown,
  ):
    | { type: 'not_found' }
    | { type: 'rate_limited'; retryAfterSec: number; message: string }
    | { type: 'unavailable'; message: string } {
    if (axios.isAxiosError(err)) {
      const axiosErr = err as AxiosError<any>;
      const status = axiosErr.response?.status;
      const bodyMsg = this.extractErrorMessage(axiosErr.response?.data);

      if (status === 404) {
        return { type: 'not_found' };
      }

      const isQuotaOrRateLimit =
        status === 429 ||
        (bodyMsg !== null &&
          /rate\s*limit|too\s*many\s*requests|quota\s*(exceeded|exhausted|limit)|limit\s*exceeded/i.test(
            bodyMsg,
          ));

      if (isQuotaOrRateLimit) {
        const retryAfterRaw = axiosErr.response?.headers?.['retry-after'];
        const retryAfterSec =
          this.parseRetryAfterSec(retryAfterRaw) ??
          Math.floor(RATE_LIMIT_COOLDOWN_MS / 1000);
        const message = bodyMsg || `${provider} rate limit exceeded`;
        this.logger.warn(`${provider} rate-limited (${status}): ${message}`);
        return { type: 'rate_limited', retryAfterSec, message };
      }

      const msg = bodyMsg || axiosErr.message || `${provider} request failed`;
      this.logger.warn(`${provider} upstream error (${status ?? 'network'}): ${msg}`);
      return { type: 'unavailable', message: msg };
    }

    const msg = err instanceof Error ? err.message : String(err);
    this.logger.warn(`${provider} unexpected error: ${msg}`);
    return { type: 'unavailable', message: msg };
  }

  private extractErrorMessage(data: unknown): string | null {
    if (!data) return null;
    if (typeof data === 'string') return data.trim() || null;
    if (typeof data === 'object') {
      const record = data as Record<string, any>;
      for (const key of ['message', 'error', 'detail']) {
        if (typeof record[key] === 'string' && record[key].trim().length > 0) {
          return record[key].trim();
        }
      }
      if (record.fault && typeof record.fault.faultstring === 'string') {
        return record.fault.faultstring.trim();
      }
    }
    return null;
  }

  private parseRetryAfterSec(raw: unknown): number | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const asInt = Number.parseInt(trimmed, 10);
    if (Number.isFinite(asInt) && String(asInt) === trimmed) {
      if (asInt <= 0) return null;
      return Math.min(asInt, MAX_RETRY_AFTER_SEC);
    }
    const ms = Date.parse(trimmed);
    if (!Number.isFinite(ms)) return null;
    const diffSec = Math.ceil((ms - Date.now()) / 1000);
    if (diffSec <= 0) return null;
    return Math.min(diffSec, MAX_RETRY_AFTER_SEC);
  }

  private async fetchYouVersion(
    config: OnlineVersionConfig,
    bookUsfm: string,
    bookName: string,
    bookNumber: number,
    chapter: number,
  ): Promise<OnlineBibleVerse[]> {
    const url = `https://api.youversion.com/v1/bibles/${config.youVersionId}/passages/${bookUsfm}.${chapter}?format=html`;
    const res = await axios.get<{ content?: string }>(url, {
      headers: { 'X-YVP-App-Key': this.youVersionAppKey },
      timeout: UPSTREAM_TIMEOUT_MS,
    });

    const html = res.data?.content ?? '';
    const verses: OnlineBibleVerse[] = [];
    const regex =
      /<span class="yv-v" v="(\d+)"><\/span>(?:<span class="yv-vlbl">([^<]+)<\/span>)?([\s\S]*?)(?=(?:<span class="yv-v" v="\d+"><\/span>|$))/g;

    for (const match of html.matchAll(regex)) {
      const vNum = Number.parseInt(match[1] ?? '1', 10) || 1;
      const rawLbl = match[2]?.trim();
      const rawVerseText = match[3] ?? '';
      const text = decodeHtmlEntities(rawVerseText.replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim();

      if (!text) continue;

      const verseObj: OnlineBibleVerse = {
        version_id: config.versionId,
        book_name: bookName,
        book_number: bookNumber,
        chapter,
        verse: vNum,
        text,
      };

      if (rawLbl && /[-–]/.test(rawLbl)) {
        const spanMatch = rawLbl.match(/(\d+)\s*[-–]\s*(\d+)/);
        if (spanMatch) {
          const start = Number.parseInt(spanMatch[1], 10) || vNum;
          const end = Number.parseInt(spanMatch[2], 10) || start;
          verseObj.verse = start;
          verseObj.verse_end = end;
          verseObj.verse_span = `${start}-${end}`;
        }
      }

      verses.push(verseObj);
    }

    verses.sort((a, b) => a.verse - b.verse);
    return verses;
  }

  private async fetchApiBible(
    config: OnlineVersionConfig,
    bookUsfm: string,
    bookName: string,
    bookNumber: number,
    chapter: number,
  ): Promise<OnlineBibleVerse[]> {
    const url = `https://api.scripture.api.bible/v1/bibles/${config.apiBibleId}/chapters/${bookUsfm}.${chapter}?content-type=json&include-notes=false&include-titles=false&include-chapter-numbers=false&include-verse-numbers=true&include-verse-spans=true`;
    const res = await axios.get<{ data?: { content?: any[] } }>(url, {
      headers: { 'api-key': this.apiBibleKey },
      timeout: UPSTREAM_TIMEOUT_MS,
    });

    const content = res.data?.data?.content;
    if (!Array.isArray(content)) return [];

    const rawVerses = new Map<string, string>();
    let currentKey: string | null = null;

    const walk = (node: any) => {
      if (!node || typeof node !== 'object') return;
      if (node.name === 'verse' && node.attrs && typeof node.attrs === 'object') {
        const numAttr = node.attrs.number ?? node.attrs.sid;
        if (numAttr !== undefined && numAttr !== null) {
          currentKey = String(numAttr).trim();
          if (!rawVerses.has(currentKey)) {
            rawVerses.set(currentKey, '');
          }
          return;
        }
      }

      if (node.type === 'text' && typeof node.text === 'string' && currentKey !== null) {
        rawVerses.set(currentKey, (rawVerses.get(currentKey) ?? '') + node.text);
      }

      if (Array.isArray(node.items)) {
        for (const child of node.items) {
          walk(child);
        }
      }
    };

    for (const node of content) {
      walk(node);
    }

    const finalVerses = new Map<number, OnlineBibleVerse>();
    for (const [key, rawText] of rawVerses.entries()) {
      const cleanText = rawText.replace(/\s+/g, ' ').trim();
      if (!cleanText) continue;

      const spanMatch = key.match(/(\d+)\s*[-–]\s*(\d+)/);
      if (spanMatch) {
        const start = Number.parseInt(spanMatch[1], 10) || 1;
        const end = Number.parseInt(spanMatch[2], 10) || start;
        finalVerses.set(start, {
          version_id: config.versionId,
          book_name: bookName,
          book_number: bookNumber,
          chapter,
          verse: start,
          verse_end: end,
          verse_span: `${start}-${end}`,
          text: cleanText,
        });
      } else {
        const singleMatch = key.match(/(\d+)$/);
        if (singleMatch) {
          const v = Number.parseInt(singleMatch[1], 10) || 1;
          finalVerses.set(v, {
            version_id: config.versionId,
            book_name: bookName,
            book_number: bookNumber,
            chapter,
            verse: v,
            text: cleanText,
          });
        }
      }
    }

    return Array.from(finalVerses.entries())
      .sort(([a], [b]) => a - b)
      .map(([, v]) => v);
  }
}
