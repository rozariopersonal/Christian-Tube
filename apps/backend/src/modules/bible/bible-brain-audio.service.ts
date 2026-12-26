import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { CacheService } from '../cache/cache.service';
import { getBibleBookMeta } from './bible-books';

export interface BibleBrainVersionSpec {
  versionId: string;
  iso: string;
  abbrCandidates: string[];
}

export interface BibleBrainChapterAudioResponse {
  versionId: string;
  bookNumber: number;
  chapter: number;
  provider: 'biblebrain';
  audioLinks: Record<string, string>;
  timings: Record<string, number[]>;
}

export interface BibleBrainAudioStatusResponse {
  bibleBrainConfigured: boolean;
  supportedVersionIds: string[];
}

interface ResolvedFileset {
  id: string;
  narratorKey: string;
  size: string;
  hasTimestamps: boolean;
}

const BIBLE_BRAIN_BASE_URL = 'https://4.dbt.io/api';
const UPSTREAM_TIMEOUT_MS = 10_000;
const CATALOG_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const CHAPTER_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes (signed CloudFront URLs)
const REDIS_CATALOG_TTL_SEC = 21_600; // 6 hours

/**
 * Maps ChristianApp Bible catalog IDs to ISO 639-3 language codes and exact
 * Bible Brain translation abbreviation candidates.
 */
export const BIBLE_BRAIN_VERSION_SPECS: Record<string, BibleBrainVersionSpec> = {
  BSB: { versionId: 'BSB', iso: 'eng', abbrCandidates: ['ENGBSB', 'BSB'] },
  KJV: { versionId: 'KJV', iso: 'eng', abbrCandidates: ['ENGKJV', 'KJV', 'KJVA'] },
  WEB: { versionId: 'WEB', iso: 'eng', abbrCandidates: ['ENGWEB', 'WEB', 'ENGWEBP'] },
  ASV: { versionId: 'ASV', iso: 'eng', abbrCandidates: ['ENGASV', 'ASV'] },
  BBE: { versionId: 'BBE', iso: 'eng', abbrCandidates: ['ENGBBE', 'BBE'] },
  YLT: { versionId: 'YLT', iso: 'eng', abbrCandidates: ['ENGYLT', 'YLT'] },
  WB: { versionId: 'WB', iso: 'eng', abbrCandidates: ['ENGWBS', 'WBS'] },
  NASB: { versionId: 'NASB', iso: 'eng', abbrCandidates: ['ENGNAS', 'NASB', 'NAS'] },
  NIV: { versionId: 'NIV', iso: 'eng', abbrCandidates: ['ENGNIV', 'NIV'] },
  NLT: { versionId: 'NLT', iso: 'eng', abbrCandidates: ['ENGNLT', 'NLT'] },
  AMP: { versionId: 'AMP', iso: 'eng', abbrCandidates: ['ENGAMP', 'AMP'] },
  MSG: { versionId: 'MSG', iso: 'eng', abbrCandidates: ['ENGMSG', 'MSG'] },
  TAOBVSI: { versionId: 'TAOBVSI', iso: 'tam', abbrCandidates: ['TAMOV', 'TAMOBS', 'TAOBVSI', 'TAMBSI'] },
  TAM_TCV: { versionId: 'TAM_TCV', iso: 'tam', abbrCandidates: ['TAMTCV', 'TAMERV'] },
  MAL_IRV: { versionId: 'MAL_IRV', iso: 'mal', abbrCandidates: ['MALIRV', 'IRV'] },
  MAL1910: { versionId: 'MAL1910', iso: 'mal', abbrCandidates: ['MALOV', 'MAL1910', 'MALBSI'] },
  MAL_MCV: { versionId: 'MAL_MCV', iso: 'mal', abbrCandidates: ['MALMCV', 'MALCLV'] },
  TEL_IRV: { versionId: 'TEL_IRV', iso: 'tel', abbrCandidates: ['TELIRV', 'IRV'] },
  TEL_TCV: { versionId: 'TEL_TCV', iso: 'tel', abbrCandidates: ['TELTCV'] },
  KAN_IRV: { versionId: 'KAN_IRV', iso: 'kan', abbrCandidates: ['KANIRV', 'IRV'] },
  KAN_KCV: { versionId: 'KAN_KCV', iso: 'kan', abbrCandidates: ['KANKCV'] },
  HIN_IRV: { versionId: 'HIN_IRV', iso: 'hin', abbrCandidates: ['HINIRV', 'IRV'] },
  HIN_HCV: { versionId: 'HIN_HCV', iso: 'hin', abbrCandidates: ['HINHCV'] },
  BEN_BCV: { versionId: 'BEN_BCV', iso: 'ben', abbrCandidates: ['BENBCV'] },
  MAR_MCV: { versionId: 'MAR_MCV', iso: 'mar', abbrCandidates: ['MARMCV'] },
  PAN_PCV: { versionId: 'PAN_PCV', iso: 'pan', abbrCandidates: ['PANPCV'] },
  URD_UCV: { versionId: 'URD_UCV', iso: 'urd', abbrCandidates: ['URDUCV'] },
  GUJ_IRV: { versionId: 'GUJ_IRV', iso: 'guj', abbrCandidates: ['GUJIRV', 'IRV'] },
  ASM_IRV: { versionId: 'ASM_IRV', iso: 'asm', abbrCandidates: ['ASMIRV', 'IRV'] },
  LUTHER1545: { versionId: 'LUTHER1545', iso: 'deu', abbrCandidates: ['DEULUT', 'DEUL12', 'LUT'] },
  SSE: { versionId: 'SSE', iso: 'spa', abbrCandidates: ['SPASSE', 'SPARVR', 'SPAR09'] },
  MARTIN: { versionId: 'MARTIN', iso: 'fra', abbrCandidates: ['FRAMRT', 'FRALSG'] },
  RIVEDUTA: { versionId: 'RIVEDUTA', iso: 'ita', abbrCandidates: ['ITARIV', 'RIV'] },
  DIODATI: { versionId: 'DIODATI', iso: 'ita', abbrCandidates: ['ITADIO', 'DIO'] },
  STATENVERTALING: { versionId: 'STATENVERTALING', iso: 'nld', abbrCandidates: ['NLDSV', 'NLD1917'] },
  POLGDANSKA: { versionId: 'POLGDANSKA', iso: 'pol', abbrCandidates: ['POLBG', 'POLGD'] },
  KAROLI: { versionId: 'KAROLI', iso: 'hun', abbrCandidates: ['HUNKAR', 'HUN'] },
  SWEDISH: { versionId: 'SWEDISH', iso: 'swe', abbrCandidates: ['SWE1917', 'SWESFB'] },
  DANISH: { versionId: 'DANISH', iso: 'dan', abbrCandidates: ['DANDET', 'DAN'] },
  PYHAAMATTU1933: { versionId: 'PYHAAMATTU1933', iso: 'fin', abbrCandidates: ['FINPR', 'FIN1938'] },
  BKR: { versionId: 'BKR', iso: 'ces', abbrCandidates: ['CESBKR', 'BKR'] },
  CROATIA: { versionId: 'CROATIA', iso: 'hrv', abbrCandidates: ['HRVIVA', 'HRV'] },
  ALB: { versionId: 'ALB', iso: 'sqi', abbrCandidates: ['SQIALB', 'ALB'] },
  KOREAN: { versionId: 'KOREAN', iso: 'kor', abbrCandidates: ['KORKRV', 'KOROLD'] },
  VIETNAMESE: { versionId: 'VIETNAMESE', iso: 'vie', abbrCandidates: ['VIE1934', 'VIEOV'] },
  CUT: { versionId: 'CUT', iso: 'cmn', abbrCandidates: ['CMNCUV', 'CHNCUV', 'CUV'] },
  JAPKOUGO: { versionId: 'JAPKOUGO', iso: 'jpn', abbrCandidates: ['JPNKOU', 'JPKOU'] },
  TAGALOG: { versionId: 'TAGALOG', iso: 'tgl', abbrCandidates: ['TGLADB', 'TGLULB'] },
  ESPERANTO: { versionId: 'ESPERANTO', iso: 'epo', abbrCandidates: ['EPOBFB', 'EPO'] },
};

/**
 * Normalizes Bible Brain `/timestamps/{fileset}/{book}/{chapter}` rows into a
 * 0-indexed array of verse start times in seconds (index 0 = verse 1).
 */
export function normalizeBibleBrainTimings(raw: unknown): number[] {
  const rows = extractDataArray(raw);
  if (rows.length === 0) return [];

  const entries: Array<{ verse: number; time: number }> = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const verseRaw = rec.verse_start ?? rec.verse;
    const timeRaw = rec.timestamp ?? rec.start_time ?? rec.timer;
    const verse = typeof verseRaw === 'number' ? verseRaw : Number(verseRaw);
    const time = typeof timeRaw === 'number' ? timeRaw : Number(timeRaw);
    if (Number.isFinite(verse) && verse >= 1 && Number.isFinite(time) && time >= 0) {
      entries.push({ verse: Math.floor(verse), time });
    }
  }
  if (entries.length === 0) return [];

  entries.sort((a, b) => a.verse - b.verse);
  const maxVerse = entries[entries.length - 1].verse;
  const result = new Array<number>(maxVerse).fill(0);
  const seen = new Set<number>();

  for (const e of entries) {
    if (!seen.has(e.verse)) {
      result[e.verse - 1] = e.time;
      seen.add(e.verse);
    }
  }

  // Carry forward previous timestamp across any omitted verses so lookup is monotonic.
  let last = 0;
  for (let i = 0; i < result.length; i++) {
    if (seen.has(i + 1)) {
      last = result[i];
    } else {
      result[i] = last;
    }
  }
  return result;
}

function extractDataArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown }).data)) {
    return (raw as { data: unknown[] }).data;
  }
  return [];
}

@Injectable()
export class BibleBrainAudioService {
  private readonly logger = new Logger(BibleBrainAudioService.name);
  private readonly isoCatalogCache = new Map<string, { expiresAt: number; bibles: any[] }>();
  private readonly chapterCache = new Map<
    string,
    { expiresAt: number; payload: BibleBrainChapterAudioResponse }
  >();
  private timestampSetCache: { expiresAt: number; ids: Set<string> } | null = null;

  constructor(
    private readonly configService: ConfigService,
    @Optional() private readonly cacheService?: CacheService,
  ) {}

  get isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  private get apiKey(): string | undefined {
    const key = this.configService.get<string>('bibleBrainApiKey');
    return typeof key === 'string' && key.trim().length > 0 ? key.trim() : undefined;
  }

  async getAudioStatus(): Promise<BibleBrainAudioStatusResponse> {
    if (!this.isConfigured) {
      return { bibleBrainConfigured: false, supportedVersionIds: [] };
    }
    return {
      bibleBrainConfigured: true,
      supportedVersionIds: Object.keys(BIBLE_BRAIN_VERSION_SPECS),
    };
  }

  async getChapterAudio(
    rawVersionId: string,
    bookNumber: number,
    chapter: number,
  ): Promise<BibleBrainChapterAudioResponse> {
    if (!this.isConfigured) {
      throw new NotFoundException('Bible Brain audio is not configured.');
    }

    const versionId = rawVersionId.trim().toUpperCase();
    const spec = BIBLE_BRAIN_VERSION_SPECS[versionId];
    if (!spec) {
      throw new NotFoundException(`Bible Brain audio is not mapped for ${versionId}.`);
    }

    const bookMeta = getBibleBookMeta(bookNumber);
    if (!bookMeta || !Number.isInteger(chapter) || chapter < 1) {
      throw new BadRequestException('Invalid book number or chapter.');
    }

    const cacheKey = `${versionId}:${bookNumber}:${chapter}`;
    const cached = this.chapterCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.payload;
    }

    const filesets = await this.resolveFilesetsForBook(spec, bookNumber);
    if (filesets.length === 0) {
      throw new NotFoundException(`No Bible Brain audio found for ${versionId}.`);
    }

    const audioLinks: Record<string, string> = {};
    const timings: Record<string, number[]> = {};

    await Promise.all(
      filesets.map(async (fs) => {
        const audioUrl = await this.fetchAudioPath(fs.id, bookMeta.usfm, chapter);
        if (!audioUrl) return;
        audioLinks[fs.narratorKey] = audioUrl;

        const verseTimings = await this.fetchVerseTimings(fs.id, bookMeta.usfm, chapter);
        if (verseTimings.length > 0) {
          timings[fs.narratorKey] = verseTimings;
        }
      }),
    );

    if (Object.keys(audioLinks).length === 0) {
      throw new NotFoundException(
        `No chapter audio available for ${versionId} ${bookMeta.englishName} ${chapter}.`,
      );
    }

    const payload: BibleBrainChapterAudioResponse = {
      versionId,
      bookNumber,
      chapter,
      provider: 'biblebrain',
      audioLinks,
      timings,
    };

    this.chapterCache.set(cacheKey, {
      expiresAt: Date.now() + CHAPTER_CACHE_TTL_MS,
      payload,
    });
    return payload;
  }

  private async resolveFilesetsForBook(
    spec: BibleBrainVersionSpec,
    bookNumber: number,
  ): Promise<ResolvedFileset[]> {
    const [bibles, timestampedIds] = await Promise.all([
      this.fetchBiblesForIso(spec.iso),
      this.fetchTimestampedFilesets(),
    ]);
    if (bibles.length === 0) return [];

    const candidatesUpper = new Set(spec.abbrCandidates.map((c) => c.toUpperCase()));
    const isOldTestament = bookNumber <= 39;

    const matchingBibles = bibles.filter((bible) => {
      const abbr = String(bible?.abbr ?? '').trim().toUpperCase();
      const vname = String(bible?.vname ?? '').trim().toUpperCase();
      return candidatesUpper.has(abbr) || candidatesUpper.has(vname);
    });
    if (matchingBibles.length === 0) return [];

    const discovered: ResolvedFileset[] = [];
    for (const bible of matchingBibles) {
      const bucketMap = bible?.filesets;
      if (!bucketMap || typeof bucketMap !== 'object') continue;

      for (const rawList of Object.values(bucketMap as Record<string, unknown>)) {
        if (!Array.isArray(rawList)) continue;
        for (const item of rawList) {
          if (!item || typeof item !== 'object') continue;
          const fs = item as Record<string, unknown>;
          const id = String(fs.id ?? '').trim();
          const type = String(fs.type ?? '').trim().toLowerCase();
          const size = String(fs.size ?? '').trim().toUpperCase();
          if (!id || (type !== 'audio' && type !== 'audio_drama')) continue;

          const coversBook =
            size === 'C' ||
            (isOldTestament && (size === 'OT' || size === 'OTP')) ||
            (!isOldTestament && (size === 'NT' || size === 'NTP'));
          if (!coversBook) continue;

          discovered.push({
            id,
            narratorKey: type === 'audio_drama' ? 'dramatized' : 'standard',
            size,
            hasTimestamps: timestampedIds.has(id),
          });
        }
      }
    }

    // Prefer timestamped filesets and deduplicate by narratorKey.
    discovered.sort((a, b) => Number(b.hasTimestamps) - Number(a.hasTimestamps));
    const byNarrator = new Map<string, ResolvedFileset>();
    for (const fs of discovered) {
      if (!byNarrator.has(fs.narratorKey)) {
        byNarrator.set(fs.narratorKey, fs);
      }
    }
    return Array.from(byNarrator.values());
  }

  private async fetchBiblesForIso(iso: string): Promise<any[]> {
    const mem = this.isoCatalogCache.get(iso);
    if (mem && mem.expiresAt > Date.now()) {
      return mem.bibles;
    }

    const loader = async (): Promise<any[]> => {
      try {
        const res = await axios.get(`${BIBLE_BRAIN_BASE_URL}/bibles`, {
          params: {
            language_code: iso,
            media: 'audio',
            limit: 100,
            v: 4,
            key: this.apiKey,
          },
          timeout: UPSTREAM_TIMEOUT_MS,
        });
        return extractDataArray(res.data);
      } catch (err) {
        this.logger.warn(`Failed to load Bible Brain catalog for ${iso}: ${String(err)}`);
        return [];
      }
    };

    const bibles =
      this.cacheService?.isEnabled()
        ? await this.cacheService.getOrSet(
            'bible_brain_catalog',
            iso,
            REDIS_CATALOG_TTL_SEC,
            loader,
          )
        : await loader();

    if (bibles.length > 0) {
      this.isoCatalogCache.set(iso, {
        expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
        bibles,
      });
    }
    return bibles;
  }

  private async fetchTimestampedFilesets(): Promise<Set<string>> {
    if (this.timestampSetCache && this.timestampSetCache.expiresAt > Date.now()) {
      return this.timestampSetCache.ids;
    }

    const loader = async (): Promise<string[]> => {
      try {
        const res = await axios.get(`${BIBLE_BRAIN_BASE_URL}/timestamps`, {
          params: { v: 4, key: this.apiKey },
          timeout: UPSTREAM_TIMEOUT_MS,
        });
        const rows = extractDataArray(res.data);
        return rows
          .map((r) => {
            if (typeof r === 'string') return r;
            if (r && typeof r === 'object') {
              return String((r as Record<string, unknown>).fileset_id ?? (r as Record<string, unknown>).id ?? '');
            }
            return '';
          })
          .filter(Boolean);
      } catch {
        return [];
      }
    };

    const list =
      this.cacheService?.isEnabled()
        ? await this.cacheService.getOrSet(
            'bible_brain_timestamps',
            'index',
            REDIS_CATALOG_TTL_SEC,
            loader,
          )
        : await loader();

    const set = new Set(list);
    this.timestampSetCache = {
      expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
      ids: set,
    };
    return set;
  }

  private async fetchAudioPath(
    filesetId: string,
    usfm: string,
    chapter: number,
  ): Promise<string | null> {
    try {
      const res = await axios.get(
        `${BIBLE_BRAIN_BASE_URL}/bibles/filesets/${encodeURIComponent(filesetId)}/${encodeURIComponent(usfm)}/${chapter}`,
        {
          params: { v: 4, key: this.apiKey },
          timeout: UPSTREAM_TIMEOUT_MS,
        },
      );
      const rows = extractDataArray(res.data);
      const first = rows[0];
      if (first && typeof first === 'object') {
        const path = (first as Record<string, unknown>).path;
        if (typeof path === 'string' && path.trim().length > 0) {
          return path.trim();
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  private async fetchVerseTimings(
    filesetId: string,
    usfm: string,
    chapter: number,
  ): Promise<number[]> {
    try {
      const res = await axios.get(
        `${BIBLE_BRAIN_BASE_URL}/timestamps/${encodeURIComponent(filesetId)}/${encodeURIComponent(usfm)}/${chapter}`,
        {
          params: { v: 4, key: this.apiKey },
          timeout: UPSTREAM_TIMEOUT_MS,
        },
      );
      return normalizeBibleBrainTimings(res.data);
    } catch {
      return [];
    }
  }
}
