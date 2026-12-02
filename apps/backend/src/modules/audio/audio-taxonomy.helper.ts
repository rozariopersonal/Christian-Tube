import { createHash } from 'crypto';
import {
  AudioCollectionType,
  AudioContentKind,
  ParsedScriptureQuery,
  ScriptureReference,
  VALID_COLLECTION_TYPES,
  VALID_CONTENT_KINDS,
} from './audio.types';

export interface BibleBookMeta {
  bookId: number;
  code: string;
  name: string;
  testament: 'OT' | 'NT';
  aliases: string[];
}

export const BIBLE_BOOKS: BibleBookMeta[] = [
  { bookId: 1, code: 'GEN', name: 'Genesis', testament: 'OT', aliases: ['gen', 'ge', 'gn'] },
  { bookId: 2, code: 'EXO', name: 'Exodus', testament: 'OT', aliases: ['exo', 'ex', 'exod'] },
  { bookId: 3, code: 'LEV', name: 'Leviticus', testament: 'OT', aliases: ['lev', 'le', 'lv'] },
  { bookId: 4, code: 'NUM', name: 'Numbers', testament: 'OT', aliases: ['num', 'nu', 'nm', 'nb'] },
  { bookId: 5, code: 'DEU', name: 'Deuteronomy', testament: 'OT', aliases: ['deu', 'deut', 'dt'] },
  { bookId: 6, code: 'JOS', name: 'Joshua', testament: 'OT', aliases: ['jos', 'josh'] },
  { bookId: 7, code: 'JDG', name: 'Judges', testament: 'OT', aliases: ['jdg', 'judg', 'jg'] },
  { bookId: 8, code: 'RUT', name: 'Ruth', testament: 'OT', aliases: ['rut', 'rth', 'ru'] },
  { bookId: 9, code: '1SA', name: '1 Samuel', testament: 'OT', aliases: ['1sa', '1sam', '1 sam', '1 samuel', 'i samuel'] },
  { bookId: 10, code: '2SA', name: '2 Samuel', testament: 'OT', aliases: ['2sa', '2sam', '2 sam', '2 samuel', 'ii samuel'] },
  { bookId: 11, code: '1KI', name: '1 Kings', testament: 'OT', aliases: ['1ki', '1kgs', '1 kgs', '1 kings', 'i kings'] },
  { bookId: 12, code: '2KI', name: '2 Kings', testament: 'OT', aliases: ['2ki', '2kgs', '2 kgs', '2 kings', 'ii kings'] },
  { bookId: 13, code: '1CH', name: '1 Chronicles', testament: 'OT', aliases: ['1ch', '1chr', '1 chr', '1 chron', '1 chronicles'] },
  { bookId: 14, code: '2CH', name: '2 Chronicles', testament: 'OT', aliases: ['2ch', '2chr', '2 chr', '2 chron', '2 chronicles'] },
  { bookId: 15, code: 'EZR', name: 'Ezra', testament: 'OT', aliases: ['ezr'] },
  { bookId: 16, code: 'NEH', name: 'Nehemiah', testament: 'OT', aliases: ['neh', 'ne'] },
  { bookId: 17, code: 'EST', name: 'Esther', testament: 'OT', aliases: ['est', 'esth'] },
  { bookId: 18, code: 'JOB', name: 'Job', testament: 'OT', aliases: ['job', 'jb'] },
  { bookId: 19, code: 'PSA', name: 'Psalms', testament: 'OT', aliases: ['psa', 'ps', 'psalm', 'psalms', 'pss'] },
  { bookId: 20, code: 'PRO', name: 'Proverbs', testament: 'OT', aliases: ['pro', 'prov', 'pr'] },
  { bookId: 21, code: 'ECC', name: 'Ecclesiastes', testament: 'OT', aliases: ['ecc', 'eccl', 'eccles'] },
  { bookId: 22, code: 'SNG', name: 'Song of Solomon', testament: 'OT', aliases: ['sng', 'song', 'sos', 'song of songs', 'canticles'] },
  { bookId: 23, code: 'ISA', name: 'Isaiah', testament: 'OT', aliases: ['isa', 'is'] },
  { bookId: 24, code: 'JER', name: 'Jeremiah', testament: 'OT', aliases: ['jer', 'je'] },
  { bookId: 25, code: 'LAM', name: 'Lamentations', testament: 'OT', aliases: ['lam', 'la'] },
  { bookId: 26, code: 'EZK', name: 'Ezekiel', testament: 'OT', aliases: ['ezk', 'eze', 'ezek'] },
  { bookId: 27, code: 'DAN', name: 'Daniel', testament: 'OT', aliases: ['dan', 'da', 'dn'] },
  { bookId: 28, code: 'HOS', name: 'Hosea', testament: 'OT', aliases: ['hos', 'ho'] },
  { bookId: 29, code: 'JOL', name: 'Joel', testament: 'OT', aliases: ['jol', 'joe', 'jl'] },
  { bookId: 30, code: 'AMO', name: 'Amos', testament: 'OT', aliases: ['amo', 'am'] },
  { bookId: 31, code: 'OBA', name: 'Obadiah', testament: 'OT', aliases: ['oba', 'ob', 'obad'] },
  { bookId: 32, code: 'JON', name: 'Jonah', testament: 'OT', aliases: ['jon', 'jnh'] },
  { bookId: 33, code: 'MIC', name: 'Micah', testament: 'OT', aliases: ['mic', 'mi'] },
  { bookId: 34, code: 'NAM', name: 'Nahum', testament: 'OT', aliases: ['nam', 'nah', 'na'] },
  { bookId: 35, code: 'HAB', name: 'Habakkuk', testament: 'OT', aliases: ['hab', 'hb'] },
  { bookId: 36, code: 'ZEP', name: 'Zephaniah', testament: 'OT', aliases: ['zep', 'zeph'] },
  { bookId: 37, code: 'HAG', name: 'Haggai', testament: 'OT', aliases: ['hag', 'hg'] },
  { bookId: 38, code: 'ZEC', name: 'Zechariah', testament: 'OT', aliases: ['zec', 'zech'] },
  { bookId: 39, code: 'MAL', name: 'Malachi', testament: 'OT', aliases: ['mal', 'ml'] },
  { bookId: 40, code: 'MAT', name: 'Matthew', testament: 'NT', aliases: ['mat', 'matt', 'mt'] },
  { bookId: 41, code: 'MRK', name: 'Mark', testament: 'NT', aliases: ['mrk', 'mar', 'mk'] },
  { bookId: 42, code: 'LUK', name: 'Luke', testament: 'NT', aliases: ['luk', 'lk'] },
  { bookId: 43, code: 'JHN', name: 'John', testament: 'NT', aliases: ['jhn', 'joh', 'jn'] },
  { bookId: 44, code: 'ACT', name: 'Acts', testament: 'NT', aliases: ['act', 'ac'] },
  { bookId: 45, code: 'ROM', name: 'Romans', testament: 'NT', aliases: ['rom', 'ro', 'rm'] },
  { bookId: 46, code: '1CO', name: '1 Corinthians', testament: 'NT', aliases: ['1co', '1cor', '1 cor', '1 corinthians', 'i corinthians'] },
  { bookId: 47, code: '2CO', name: '2 Corinthians', testament: 'NT', aliases: ['2co', '2cor', '2 cor', '2 corinthians', 'ii corinthians'] },
  { bookId: 48, code: 'GAL', name: 'Galatians', testament: 'NT', aliases: ['gal', 'ga'] },
  { bookId: 49, code: 'EPH', name: 'Ephesians', testament: 'NT', aliases: ['eph', 'ephes'] },
  { bookId: 50, code: 'PHP', name: 'Philippians', testament: 'NT', aliases: ['php', 'phil', 'pp'] },
  { bookId: 51, code: 'COL', name: 'Colossians', testament: 'NT', aliases: ['col'] },
  { bookId: 52, code: '1TH', name: '1 Thessalonians', testament: 'NT', aliases: ['1th', '1thess', '1 thess', '1 thessalonians'] },
  { bookId: 53, code: '2TH', name: '2 Thessalonians', testament: 'NT', aliases: ['2th', '2thess', '2 thess', '2 thessalonians'] },
  { bookId: 54, code: '1TI', name: '1 Timothy', testament: 'NT', aliases: ['1ti', '1tim', '1 tim', '1 timothy'] },
  { bookId: 55, code: '2TI', name: '2 Timothy', testament: 'NT', aliases: ['2ti', '2tim', '2 tim', '2 timothy'] },
  { bookId: 56, code: 'TIT', name: 'Titus', testament: 'NT', aliases: ['tit', 'ti'] },
  { bookId: 57, code: 'PHM', name: 'Philemon', testament: 'NT', aliases: ['phm', 'philem'] },
  { bookId: 58, code: 'HEB', name: 'Hebrews', testament: 'NT', aliases: ['heb'] },
  { bookId: 59, code: 'JAS', name: 'James', testament: 'NT', aliases: ['jas', 'jam', 'jm'] },
  { bookId: 60, code: '1PE', name: '1 Peter', testament: 'NT', aliases: ['1pe', '1pet', '1 pet', '1 peter'] },
  { bookId: 61, code: '2PE', name: '2 Peter', testament: 'NT', aliases: ['2pe', '2pet', '2 pet', '2 peter'] },
  { bookId: 62, code: '1JN', name: '1 John', testament: 'NT', aliases: ['1jn', '1john', '1 john', '1 jn'] },
  { bookId: 63, code: '2JN', name: '2 John', testament: 'NT', aliases: ['2jn', '2john', '2 john', '2 jn'] },
  { bookId: 64, code: '3JN', name: '3 John', testament: 'NT', aliases: ['3jn', '3john', '3 john', '3 jn'] },
  { bookId: 65, code: 'JUD', name: 'Jude', testament: 'NT', aliases: ['jud'] },
  { bookId: 66, code: 'REV', name: 'Revelation', testament: 'NT', aliases: ['rev', 're', 'revelations'] },
];

const BOOK_BY_ID = new Map<number, BibleBookMeta>();
const BOOK_BY_TOKEN = new Map<string, BibleBookMeta>();

for (const book of BIBLE_BOOKS) {
  BOOK_BY_ID.set(book.bookId, book);
  BOOK_BY_TOKEN.set(book.code.toLowerCase(), book);
  BOOK_BY_TOKEN.set(book.name.toLowerCase(), book);
  for (const alias of book.aliases) {
    BOOK_BY_TOKEN.set(alias.toLowerCase(), book);
  }
}

export function resolveBibleBook(
  input: string | number | null | undefined,
): BibleBookMeta | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    return BOOK_BY_ID.get(input) ?? null;
  }
  const trimmed = String(input).trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    return BOOK_BY_ID.get(parseInt(trimmed, 10)) ?? null;
  }
  const normalized = trimmed.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  return BOOK_BY_TOKEN.get(normalized) ?? null;
}

export function getBibleBookMatchTokens(book: BibleBookMeta): string[] {
  const tokens = new Set<string>([
    book.code,
    book.code.toLowerCase(),
    book.name,
    book.name.toLowerCase(),
    String(book.bookId),
  ]);
  for (const alias of book.aliases) {
    tokens.add(alias);
    tokens.add(alias.toUpperCase());
  }
  return Array.from(tokens);
}

/**
 * Parses natural scripture search queries such as:
 * - "Romans 8"
 * - "Rom 8:28"
 * - "1 Corinthians 13"
 * - "Psalm 23:1"
 * - "Genesis 1"
 * - "Romans"
 */
export function parseScriptureQuery(query: string): ParsedScriptureQuery | null {
  const clean = String(query || '').trim();
  if (!clean) return null;

  // Match optional leading book number (1/2/3), book name words, optional chapter(:verse)
  const match = clean.match(
    /^([1-3]?\s*[a-zA-Z][a-zA-Z\s.]{1,24}?)(?:\s+(\d{1,3})(?::(\d{1,3}))?)?$/,
  );
  if (!match) return null;

  const rawBook = match[1].trim();
  const book = resolveBibleBook(rawBook);
  if (!book) return null;

  const chapter = match[2] ? parseInt(match[2], 10) : undefined;
  const verse = match[3] ? parseInt(match[3], 10) : undefined;

  return {
    bookId: book.bookId,
    bookCode: book.code,
    bookName: book.name,
    chapter,
    verse,
    matchTokens: getBibleBookMatchTokens(book),
  };
}

const SERMON_CATEGORIES = new Set([
  'general sermons',
  'christian living',
  'foundations',
  'the church',
  'discipleship',
  'family & home',
  'family and home',
  'conferences',
  'daily devotions',
  'sermons',
]);

const BIBLE_TEACHING_CATEGORIES = new Set([
  'verse by verse',
  'bible survey',
  'bible study',
  'bible teaching',
]);

const SONG_CATEGORIES = new Set(['songs', 'music', 'worship']);

/**
 * Approved category -> contentKind mapping (Spec §7.2).
 */
export function mapLegacyCategoryToContentKind(
  category?: string | null,
  explicitKind?: string | null,
): AudioContentKind {
  if (
    explicitKind &&
    (VALID_CONTENT_KINDS as readonly string[]).includes(explicitKind)
  ) {
    return explicitKind as AudioContentKind;
  }

  const normalized = String(category || '').trim().toLowerCase();
  if (!normalized) return 'other';
  if (SONG_CATEGORIES.has(normalized)) return 'song';
  if (BIBLE_TEACHING_CATEGORIES.has(normalized)) return 'bibleTeaching';
  if (SERMON_CATEGORIES.has(normalized)) return 'sermon';
  // Multilingual, YouTube, or unmapped categories -> 'other'
  return 'other';
}

export function mapLegacyCategoryToCollectionType(
  category?: string | null,
  explicitType?: string | null,
): AudioCollectionType {
  if (
    explicitType &&
    (VALID_COLLECTION_TYPES as readonly string[]).includes(explicitType)
  ) {
    return explicitType as AudioCollectionType;
  }
  const normalized = String(category || '').trim().toLowerCase();
  if (SONG_CATEGORIES.has(normalized)) return 'album';
  if (normalized === 'youtube') return 'archive';
  return 'series';
}

const LANGUAGE_NAME_TO_CODE: Record<string, string> = {
  english: 'en',
  tamil: 'ta',
  hindi: 'hi',
  telugu: 'te',
  malayalam: 'ml',
  kannada: 'kn',
  spanish: 'es',
  french: 'fr',
  german: 'de',
  chinese: 'zh',
  mandarin: 'zh',
  arabic: 'ar',
  portuguese: 'pt',
  marathi: 'mr',
  bengali: 'bn',
  gujarati: 'gu',
  punjabi: 'pa',
  urdu: 'ur',
  odia: 'or',
  assamese: 'as',
  nepali: 'ne',
  korean: 'ko',
  japanese: 'ja',
  russian: 'ru',
  indonesian: 'id',
  swahili: 'sw',
  italian: 'it',
  dutch: 'nl',
  polish: 'pl',
  romanian: 'ro',
  ukrainian: 'uk',
  multilingual: 'mul',
};

export function normalizeLanguageCode(raw?: string | null): string | null {
  const trimmed = String(raw || '').trim().toLowerCase();
  if (!trimmed) return null;
  if (LANGUAGE_NAME_TO_CODE[trimmed]) {
    return LANGUAGE_NAME_TO_CODE[trimmed];
  }
  if (/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function normalizeLanguages(
  languages?: unknown,
  fallbackLanguage?: string | null,
): string[] {
  const result = new Set<string>();
  const addRaw = (val: unknown) => {
    if (typeof val !== 'string') return;
    for (const part of val.split(/[,/|]+/)) {
      const code = normalizeLanguageCode(part);
      if (code) result.add(code);
    }
  };

  if (Array.isArray(languages)) {
    for (const item of languages) addRaw(item);
  } else if (typeof languages === 'string') {
    addRaw(languages);
  }

  if (result.size === 0 && fallbackLanguage) {
    addRaw(fallbackLanguage);
  }

  return result.size > 0 ? Array.from(result).sort() : ['und'];
}

export function slugifyTopic(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function humanizeTopicLabel(slug: string): string {
  return String(slug || '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const NON_TOPIC_CATEGORIES = new Set(['youtube', 'multilingual', 'other', 'general']);

export function normalizeTopics(
  topics?: unknown,
  fallbackCategory?: string | null,
): string[] {
  const set = new Set<string>();
  if (Array.isArray(topics)) {
    for (const t of topics) {
      if (typeof t === 'string') {
        const slug = slugifyTopic(t);
        if (slug) set.add(slug);
      }
    }
  } else if (typeof topics === 'string') {
    for (const part of topics.split(',')) {
      const slug = slugifyTopic(part);
      if (slug) set.add(slug);
    }
  }

  if (set.size === 0 && fallbackCategory) {
    const lower = fallbackCategory.trim().toLowerCase();
    if (lower && !NON_TOPIC_CATEGORIES.has(lower)) {
      const slug = slugifyTopic(fallbackCategory);
      if (slug) set.add(slug);
    }
  }

  return Array.from(set).sort();
}

export function normalizeScriptureReferences(input: {
  scriptureReferences?: unknown;
  scriptureBook?: string | null;
  scriptureChapter?: number | null;
  scriptureVerse?: number | null;
}): ScriptureReference[] {
  const refs: ScriptureReference[] = [];

  if (Array.isArray(input.scriptureReferences)) {
    for (const item of input.scriptureReferences) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const book = resolveBibleBook(
        (obj.bookId as number | string | undefined) ??
          (obj.bookCode as string | undefined) ??
          (obj.book as string | undefined),
      );
      if (!book) continue;
      const startChapter =
        typeof obj.startChapter === 'number' ? obj.startChapter : null;
      const startVerse =
        typeof obj.startVerse === 'number' ? obj.startVerse : null;
      const endChapter =
        typeof obj.endChapter === 'number' ? obj.endChapter : null;
      const endVerse = typeof obj.endVerse === 'number' ? obj.endVerse : null;
      const label =
        typeof obj.label === 'string' && obj.label.trim()
          ? obj.label.trim()
          : formatScriptureLabel(book.name, startChapter, startVerse, endChapter, endVerse);

      refs.push({
        bookId: book.bookId,
        bookCode: book.code,
        bookName: book.name,
        startChapter,
        startVerse,
        endChapter,
        endVerse,
        label,
      });
    }
  }

  if (refs.length === 0 && input.scriptureBook) {
    const book = resolveBibleBook(input.scriptureBook);
    if (book) {
      const startChapter =
        typeof input.scriptureChapter === 'number'
          ? input.scriptureChapter
          : null;
      const startVerse =
        typeof input.scriptureVerse === 'number' ? input.scriptureVerse : null;
      refs.push({
        bookId: book.bookId,
        bookCode: book.code,
        bookName: book.name,
        startChapter,
        startVerse,
        endChapter: null,
        endVerse: null,
        label: formatScriptureLabel(book.name, startChapter, startVerse),
      });
    }
  }

  return refs;
}

function formatScriptureLabel(
  bookName: string,
  startChapter?: number | null,
  startVerse?: number | null,
  endChapter?: number | null,
  endVerse?: number | null,
): string {
  if (!startChapter) return bookName;
  let out = `${bookName} ${startChapter}`;
  if (startVerse) {
    out += `:${startVerse}`;
    if (endChapter && endChapter !== startChapter) {
      out += `-${endChapter}${endVerse ? `:${endVerse}` : ''}`;
    } else if (endVerse && endVerse !== startVerse) {
      out += `-${endVerse}`;
    }
  } else if (endChapter && endChapter !== startChapter) {
    out += `-${endChapter}`;
  }
  return out;
}

export interface CanonicalTrackHashInput {
  id: string;
  title: string;
  sequence: number;
  durationSeconds: number;
  audioUrl: string;
  streamUrl?: string | null;
  fallbackUrl?: string | null;
  ifCoverUrl?: string | null;
  thumbnailUrl?: string | null;
  youtubeVideoId?: string | null;
  publishedAt?: string | null;
  contentKind: string;
  teachingSubtype?: string | null;
  languages: string[];
  topics: string[];
  scriptureBook?: string | null;
  scriptureChapter?: number | null;
  scriptureVerse?: number | null;
  scriptureReferences: ScriptureReference[];
  downloadAllowed: boolean;
  seekable: boolean;
  alignmentOffsetSeconds?: number | null;
}

export interface CanonicalSeriesHashInput {
  id: string;
  title: string;
  description?: string | null;
  category?: string | null;
  language?: string | null;
  coverUrl?: string | null;
  channelId?: string | null;
  collectionType: string;
  contentKinds: string[];
  languages: string[];
  topics: string[];
}

/**
 * Deterministic SHA-256 metadata hash for an individual track (zero speaker,
 * excludes mutable sync timestamps).
 */
export function computeTrackMetadataHash(
  track: CanonicalTrackHashInput,
): string {
  return createHash('sha256').update(JSON.stringify(track)).digest('hex');
}

/**
 * Deterministic SHA-256 metadata hash for a series + its ordered tracks.
 * Detects any metadata or track edit even when trackCount is unchanged.
 */
export function computeSeriesMetadataHash(
  series: CanonicalSeriesHashInput,
  tracks: CanonicalTrackHashInput[],
): string {
  return createHash('sha256')
    .update(JSON.stringify({ series, tracks }))
    .digest('hex');
}
