import type { BibleVerseLocation } from '../models/bible-verse-selection';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import {
  DEFAULT_HIGHLIGHT_HEX,
  HIGHLIGHT_PALETTE,
  findSwatchByHex,
  migrateLegacyWebHex,
} from '../../../shared/ui/highlight-palette';
import { AuthService } from '../../../core/auth/auth.service';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { SyncUserItem, UserItemsSyncService } from '../../../core/services/user-items-sync.service';
import { OnlineBibleService } from './online-bible.service';
import {
  BOOK_ABBREVS,
  BibleBook,
  BibleBookmark,
  BibleSemanticSearchResponse,
  BibleVerse,
  ChapterStudy,
  VerseCrossRefs,
} from '../models/bible.model';

const KEY_STATE = 'bible_reader_state';
const KEY_HIGHLIGHTS = 'bible_highlights';
const KEY_BOOKMARKS = 'bible_bookmarks';
const KEY_NOTES = 'bible_notes';
const FALLBACK_VERSION = 'kjv';
const INCOMPLETE_VERSIONS = new Set(['nasb', 'nlt', 'msg']);

const ENGLISH_BOOK_NAMES: readonly string[] = [
  '',
  'Genesis',
  'Exodus',
  'Leviticus',
  'Numbers',
  'Deuteronomy',
  'Joshua',
  'Judges',
  'Ruth',
  '1 Samuel',
  '2 Samuel',
  '1 Kings',
  '2 Kings',
  '1 Chronicles',
  '2 Chronicles',
  'Ezra',
  'Nehemiah',
  'Esther',
  'Job',
  'Psalms',
  'Proverbs',
  'Ecclesiastes',
  'Song of Solomon',
  'Isaiah',
  'Jeremiah',
  'Lamentations',
  'Ezekiel',
  'Daniel',
  'Hosea',
  'Joel',
  'Amos',
  'Obadiah',
  'Jonah',
  'Micah',
  'Nahum',
  'Habakkuk',
  'Zephaniah',
  'Haggai',
  'Zechariah',
  'Malachi',
  'Matthew',
  'Mark',
  'Luke',
  'John',
  'Acts',
  'Romans',
  '1 Corinthians',
  '2 Corinthians',
  'Galatians',
  'Ephesians',
  'Philippians',
  'Colossians',
  '1 Thessalonians',
  '2 Thessalonians',
  '1 Timothy',
  '2 Timothy',
  'Titus',
  'Philemon',
  'Hebrews',
  'James',
  '1 Peter',
  '2 Peter',
  '1 John',
  '2 John',
  '3 John',
  'Jude',
  'Revelation',
];

const MAX_HIGHLIGHT_RANGE = 200;

@Injectable({ providedIn: 'root' })
export class BibleService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly releases = inject(ReleaseDataService);
  private readonly appearance = inject(ReaderAppearanceService);
  private readonly onlineBible = inject(OnlineBibleService);
  private readonly itemsSync = inject(UserItemsSyncService);

  readonly version = signal<string>(
    this.readState().version ?? this.appearance.primaryBibleVersion().toLowerCase(),
  );
  readonly bookNumber = signal<number>(this.readState().bookNumber ?? 1);
  readonly chapter = signal<number>(this.readState().chapter ?? 1);

  readonly books = signal<BibleBook[]>([]);
  readonly verses = signal<BibleVerse[]>([]);
  readonly crossRefs = signal<VerseCrossRefs[]>([]);
  readonly crossRefsLoading = signal<boolean>(false);
  readonly crossRefsError = signal<string | null>(null);
  readonly study = signal<ChapterStudy | null>(null);
  readonly studyLoading = signal<boolean>(false);
  readonly studyError = signal<string | null>(null);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly fallbackNotice = signal<string | null>(null);
  readonly compareVersions = signal<string[]>([]);

  readonly highlights = signal<Record<string, string>>({});
  readonly bookmarks = signal<BibleBookmark[]>([]);
  readonly notes = signal<Record<string, string>>({});

  private syncedUserId: string | null | undefined = undefined;
  private lastPrimaryBibleVersion: string | undefined = undefined;
  private versionRequest = 0;
  private chapterRequest = 0;
  private crossRefsRequestId = 0;
  private studyRequestId = 0;

  constructor() {
    this.reloadAnnotationsFromCache();

    effect(() => {
      const uid = this.auth.currentUser()?.id ?? null;
      if (uid !== this.syncedUserId) {
        this.syncedUserId = uid;
        untracked(() => this.reloadAnnotationsFromCache());
      }
    });

    effect(() => {
      const nextPrimary = this.appearance.primaryBibleVersion()?.trim().toLowerCase();
      if (!nextPrimary) return;
      if (this.lastPrimaryBibleVersion === undefined) {
        this.lastPrimaryBibleVersion = nextPrimary;
        return;
      }
      if (nextPrimary === this.lastPrimaryBibleVersion) return;
      this.lastPrimaryBibleVersion = nextPrimary;
      untracked(() => {
        if (this.version() !== nextPrimary) {
          this.version.set(nextPrimary);
          this.saveState();
        }
      });
    });

    effect(() => {
      const remote = this.itemsSync.remoteItems();
      untracked(() => {
        if (!this.auth.isAuthenticated()) return;
        this.applyRemoteBibleItems(remote);
      });
    });
  }

  private reloadAnnotationsFromCache(): void {
    const rawHl = this.readUserJson<Record<string, string>>(KEY_HIGHLIGHTS, {});
    const migratedHl: Record<string, string> = {};
    let changed = false;
    for (const [k, v] of Object.entries(rawHl)) {
      const next = migrateLegacyWebHex(v);
      if (next !== v) changed = true;
      migratedHl[k] = next;
    }
    if (changed) this.writeUserJson(KEY_HIGHLIGHTS, migratedHl);
    this.highlights.set(migratedHl);
    this.bookmarks.set(this.readUserJson<BibleBookmark[]>(KEY_BOOKMARKS, []));
    this.notes.set(this.readUserJson<Record<string, string>>(KEY_NOTES, {}));
  }

  readonly currentBook = computed(
    () =>
      this.books().find((b) => b.bookNumber === this.bookNumber()) ?? {
        bookNumber: this.bookNumber(),
        name: `Book ${this.bookNumber()}`,
        chapters: 1,
      },
  );

  readonly currentBookAbbrev = computed(
    () => BOOK_ABBREVS[this.bookNumber()] || String(this.bookNumber()),
  );

  async init(overrides?: { version?: string; book?: string; chapter?: number }): Promise<void> {
    const targetVersion = overrides?.version?.trim() || this.version();
    await this.loadVersion(
      targetVersion,
      overrides?.book ?? this.bookNumber(),
      overrides?.chapter ?? this.chapter(),
    );
  }

  resolveBookNumber(
    bookParam: string | number,
    booksList: BibleBook[] = this.books(),
  ): number | null {
    if (typeof bookParam === 'number') {
      return bookParam >= 1 && bookParam <= 66 ? bookParam : null;
    }
    const raw = bookParam.trim();
    if (!raw) return null;

    const num = Number(raw);
    if (Number.isInteger(num) && num >= 1 && num <= 66) {
      return num;
    }

    const upper = raw.toUpperCase();
    const abbrevIdx = BOOK_ABBREVS.indexOf(upper);
    if (abbrevIdx > 0) return abbrevIdx;

    const normalized = raw.toLowerCase().replace(/[-_]+/g, ' ');
    const exactMatch = booksList.find((b) => b.name.toLowerCase() === normalized);
    if (exactMatch) return exactMatch.bookNumber;

    const englishExactIdx = ENGLISH_BOOK_NAMES.findIndex(
      (name, idx) => idx > 0 && name.toLowerCase() === normalized,
    );
    if (englishExactIdx > 0) return englishExactIdx;

    const prefixMatch = booksList.find((b) => b.name.toLowerCase().startsWith(normalized));
    if (prefixMatch) return prefixMatch.bookNumber;

    const englishPrefixIdx = ENGLISH_BOOK_NAMES.findIndex(
      (name, idx) => idx > 0 && name.toLowerCase().startsWith(normalized),
    );
    return englishPrefixIdx > 0 ? englishPrefixIdx : null;
  }

  private bookNamesCache: Record<string, Record<string, string>> | null = null;

  private async getLocalizedBookNames(versionId: string): Promise<Record<string, string> | null> {
    if (!this.bookNamesCache) {
      try {
        this.bookNamesCache =
          await this.releases.getJson<Record<string, Record<string, string>>>('book_names.json');
      } catch {
        this.bookNamesCache = {};
      }
    }
    return this.bookNamesCache[versionId.toLowerCase()] ?? null;
  }

  async loadVersion(
    versionId: string,
    bookRef: number | string = this.bookNumber(),
    ch = this.chapter(),
  ): Promise<void> {
    const request = ++this.versionRequest;
    ++this.chapterRequest;
    const cleanVer = versionId.toLowerCase();
    this.version.set(cleanVer);
    this.loading.set(true);
    this.error.set(null);
    try {
      let rawBooks: BibleBook[];
      try {
        rawBooks = await this.releases.getJson<BibleBook[]>(`bibles/${cleanVer}/books.json`);
      } catch (err) {
        if (!this.onlineBible.isOnlineVersion(cleanVer)) throw err;
        rawBooks = await this.releases.getJson<BibleBook[]>(
          `bibles/${FALLBACK_VERSION}/books.json`,
        );
      }
      const localized = await this.getLocalizedBookNames(cleanVer);
      if (request !== this.versionRequest) return;
      const books = localized
        ? rawBooks.map((b) => ({
            ...b,
            name: localized[String(b.bookNumber)] ?? b.name,
          }))
        : rawBooks;
      this.books.set(books);
      const resolvedNum = this.resolveBookNumber(bookRef, books);
      const validBook =
        resolvedNum ? books.find((b) => b.bookNumber === resolvedNum) : books[0];
      if (!validBook) throw new Error('The requested book is unavailable in this version');
      const clampedCh = Math.min(validBook.chapters, Math.max(1, ch));
      await this.loadChapter(validBook.bookNumber, clampedCh);
    } catch (err) {
      if (request !== this.versionRequest) return;
      if (cleanVer !== FALLBACK_VERSION) {
        await this.loadVersion(FALLBACK_VERSION, bookRef, ch);
        return;
      }
      this.error.set(err instanceof Error ? err.message : 'Unable to load Bible version');
      this.loading.set(false);
    }
  }

  async loadChapter(bookNum: number, ch: number): Promise<void> {
    const request = ++this.chapterRequest;
    const ver = this.version();
    const isCurrent = () => request === this.chapterRequest && ver === this.version();
    this.bookNumber.set(bookNum);
    this.chapter.set(ch);
    this.saveState();
    this.loading.set(true);
    this.error.set(null);
    this.fallbackNotice.set(null);

    try {
      const verses = await this.fetchVersionChapter(ver, bookNum, ch);
      if (!isCurrent()) return;
      this.verses.set(verses);
    } catch (err) {
      if (!isCurrent()) return;
      if (ver !== FALLBACK_VERSION) {
        try {
          const fallbackVerses = await this.releases.getJson<BibleVerse[]>(
            `bibles/${FALLBACK_VERSION}/${bookNum}/${ch}.json`,
          );
          if (!isCurrent()) return;
          this.verses.set(fallbackVerses);
          this.fallbackNotice.set(
            `This chapter is unavailable in ${ver.toUpperCase()} — showing ${FALLBACK_VERSION.toUpperCase()}.`,
          );
        } catch {
          if (!isCurrent()) return;
          this.verses.set([]);
          this.error.set(err instanceof Error ? err.message : 'Unable to load chapter');
        }
      } else {
        this.verses.set([]);
        this.error.set(err instanceof Error ? err.message : 'Unable to load chapter');
      }
    } finally {
      if (isCurrent()) this.loading.set(false);
    }

    if (!isCurrent()) return;

    // Load cross-references & study concepts in background
    void this.loadCrossRefsForChapter(bookNum, ch);
    void this.loadStudyForChapter(ver, bookNum, ch);

    this.preloadBibleInBackground(ver, bookNum, ch);
  }

  private isNotFoundError(err: unknown): boolean {
    return (err as { status?: number } | null)?.status === 404;
  }

  async loadCrossRefsForChapter(bookNum: number, ch: number): Promise<void> {
    const reqId = ++this.crossRefsRequestId;
    const abbrev = BOOK_ABBREVS[bookNum];
    if (!abbrev) {
      this.crossRefs.set([]);
      this.crossRefsError.set(null);
      this.crossRefsLoading.set(false);
      return;
    }

    this.crossRefs.set([]);
    this.crossRefsError.set(null);
    this.crossRefsLoading.set(true);
    try {
      const refs = await this.releases.getJson<VerseCrossRefs[]>(
        `cross_references/${abbrev}/${ch}.json`,
      );
      if (reqId !== this.crossRefsRequestId) return;
      this.crossRefs.set(Array.isArray(refs) ? refs : []);
    } catch (err) {
      if (reqId !== this.crossRefsRequestId) return;
      this.crossRefs.set([]);
      if (!this.isNotFoundError(err)) {
        this.crossRefsError.set('Unable to load cross-references.');
      }
    } finally {
      if (reqId === this.crossRefsRequestId) {
        this.crossRefsLoading.set(false);
      }
    }
  }

  async retryCrossRefs(): Promise<void> {
    await this.loadCrossRefsForChapter(this.bookNumber(), this.chapter());
  }

  async loadStudyForChapter(ver: string, bookNum: number, ch: number): Promise<void> {
    const reqId = ++this.studyRequestId;
    const bb = String(bookNum).padStart(2, '0');
    const ccc = String(ch).padStart(3, '0');

    this.study.set(null);
    this.studyError.set(null);
    this.studyLoading.set(true);
    try {
      const st = await this.releases.getJson<ChapterStudy>(
        `study/${ver}/chapters/b${bb}_c${ccc}.json`,
      );
      if (reqId !== this.studyRequestId) return;
      this.study.set(st);
    } catch (err) {
      if (reqId !== this.studyRequestId) return;
      this.study.set(null);
      if (!this.isNotFoundError(err)) {
        this.studyError.set('Unable to load study notes.');
      }
    } finally {
      if (reqId === this.studyRequestId) {
        this.studyLoading.set(false);
      }
    }
  }

  async retryStudy(): Promise<void> {
    await this.loadStudyForChapter(this.version(), this.bookNumber(), this.chapter());
  }

  bookNameForNumber(bookNum: number): string {
    return (
      this.books().find((b) => b.bookNumber === bookNum)?.name ??
      ENGLISH_BOOK_NAMES[bookNum] ??
      BOOK_ABBREVS[bookNum] ??
      `Book ${bookNum}`
    );
  }

  bookNameForAbbrev(abbrev: string, bookNum?: number): string {
    const resolved =
      bookNum && bookNum >= 1 && bookNum <= 66
        ? bookNum
        : BOOK_ABBREVS.indexOf(abbrev.trim().toUpperCase());
    if (resolved > 0) {
      return this.bookNameForNumber(resolved);
    }
    return abbrev.toUpperCase();
  }

  private preloadBibleInBackground(ver: string, bookNum: number, ch: number): void {
    if (INCOMPLETE_VERSIONS.has(ver)) return;
    const books = this.books();
    const cur = books.find((b) => b.bookNumber === bookNum);
    if (!cur) return;

    const adjacent: Array<{ b: number; c: number }> = [];
    if (ch < cur.chapters) {
      adjacent.push({ b: bookNum, c: ch + 1 });
    } else {
      const nextBook = books.find((b) => b.bookNumber === bookNum + 1);
      if (nextBook) adjacent.push({ b: nextBook.bookNumber, c: 1 });
    }

    if (ch > 1) {
      adjacent.push({ b: bookNum, c: ch - 1 });
    } else {
      const prevBook = books.find((b) => b.bookNumber === bookNum - 1);
      if (prevBook) adjacent.push({ b: prevBook.bookNumber, c: prevBook.chapters });
    }

    for (const t of adjacent) {
      this.releases.prefetchJson(`bibles/${ver}/${t.b}/${t.c}.json`);
      const adjAbbrev = BOOK_ABBREVS[t.b];
      if (adjAbbrev) {
        this.releases.prefetchJson(`cross_references/${adjAbbrev}/${t.c}.json`);
      }
    }

    // Tier 2: Preload remaining chapters of the current Bible book into IndexedDB
    const bookPaths: string[] = [];
    for (let c = ch + 2; c <= cur.chapters; c++) {
      bookPaths.push(`bibles/${ver}/${bookNum}/${c}.json`);
    }
    for (let c = ch - 2; c >= 1; c--) {
      bookPaths.push(`bibles/${ver}/${bookNum}/${c}.json`);
    }
    if (bookPaths.length > 0) {
      void this.releases.prefetchBatch(bookPaths, {
        concurrency: 3,
        maxTotalBytes: 1_048_576,
        shouldContinue: () => this.version() === ver && this.bookNumber() === bookNum,
      });
    }
  }

  prevChapter(): void {
    const ch = this.chapter();
    if (ch > 1) {
      void this.loadChapter(this.bookNumber(), ch - 1);
      return;
    }
    const prevBook = this.books().find((b) => b.bookNumber === this.bookNumber() - 1);
    if (prevBook) {
      void this.loadChapter(prevBook.bookNumber, prevBook.chapters);
    }
  }

  nextChapter(): void {
    const cur = this.currentBook();
    if (this.chapter() < cur.chapters) {
      void this.loadChapter(cur.bookNumber, this.chapter() + 1);
      return;
    }
    const nextBook = this.books().find((b) => b.bookNumber === cur.bookNumber + 1);
    if (nextBook) {
      void this.loadChapter(nextBook.bookNumber, 1);
    }
  }

  jumpToAbbrev(abbrev: string, chapter: number): void {
    const idx = BOOK_ABBREVS.indexOf(abbrev.toUpperCase());
    if (idx > 0) {
      void this.loadChapter(idx, chapter);
    }
  }

  verseLocation(): BibleVerseLocation {
    return {
      bookNumber: this.bookNumber(),
      bookName: this.currentBook().name,
      chapter: this.chapter(),
    };
  }

  verseKey(verseNum: number): string {
    return this.verseKeyFor(this.bookNumber(), this.chapter(), verseNum);
  }

  verseKeyFor(bookNum: number, ch: number, verseNum: number): string {
    return `${bookNum}:${ch}:${verseNum}`;
  }

  toggleCompareVersion(versionId: string): void {
    const clean = versionId.toLowerCase();
    if (clean === this.version()) return;
    const cur = this.compareVersions();
    if (cur.includes(clean)) {
      this.compareVersions.set(cur.filter((v) => v !== clean));
    } else if (cur.length < 2) {
      this.compareVersions.set([...cur, clean]);
    } else {
      this.compareVersions.set([cur[1], clean]);
    }
  }

  clearCompareVersions(): void {
    this.compareVersions.set([]);
  }

  prevChapterOf(
    bookNum: number,
    ch: number,
  ): { bookNumber: number; bookName: string; chapter: number } | null {
    const books = this.books();
    const cur = books.find((b) => b.bookNumber === bookNum);
    if (!cur) return null;
    if (ch > 1) {
      return { bookNumber: bookNum, bookName: cur.name, chapter: ch - 1 };
    }
    const prevBook = books.find((b) => b.bookNumber === bookNum - 1);
    if (prevBook) {
      return {
        bookNumber: prevBook.bookNumber,
        bookName: prevBook.name,
        chapter: prevBook.chapters,
      };
    }
    return null;
  }

  nextChapterOf(
    bookNum: number,
    ch: number,
  ): { bookNumber: number; bookName: string; chapter: number } | null {
    const books = this.books();
    const cur = books.find((b) => b.bookNumber === bookNum);
    if (!cur) return null;
    if (ch < cur.chapters) {
      return { bookNumber: bookNum, bookName: cur.name, chapter: ch + 1 };
    }
    const nextBook = books.find((b) => b.bookNumber === bookNum + 1);
    if (nextBook) {
      return {
        bookNumber: nextBook.bookNumber,
        bookName: nextBook.name,
        chapter: 1,
      };
    }
    return null;
  }

  private async fetchVersionChapter(
    ver: string,
    bookNum: number,
    ch: number,
  ): Promise<BibleVerse[]> {
    const clean = ver.toLowerCase();
    if (this.onlineBible.isOnlineVersion(clean)) {
      try {
        return await this.onlineBible.fetchChapter(clean, bookNum, ch);
      } catch {
        // Fall back to releases CDN if online API fails
      }
    }
    const verses = await this.releases.getJson<BibleVerse[]>(
      `bibles/${clean}/${bookNum}/${ch}.json`,
    );
    if (verses.length > 0 && this.onlineBible.isOnlineVersion(clean)) {
      this.onlineBible.clearUnavailable(clean);
    }
    return verses;
  }

  async fetchChapterVerses(
    versionId: string,
    bookNum: number,
    ch: number,
    allowFallback = false,
  ): Promise<BibleVerse[]> {
    const clean = versionId.toLowerCase();
    try {
      return await this.fetchVersionChapter(clean, bookNum, ch);
    } catch {
      if (allowFallback && clean !== FALLBACK_VERSION) {
        try {
          return await this.releases.getJson<BibleVerse[]>(
            `bibles/${FALLBACK_VERSION}/${bookNum}/${ch}.json`,
          );
        } catch {
          return [];
        }
      }
      return [];
    }
  }

  async searchSemantic(query: string, limit = 30): Promise<BibleSemanticSearchResponse> {
    const clean = query.trim();
    if (!clean) return { query: clean, count: 0, results: [] };
    return firstValueFrom(
      this.api.get<BibleSemanticSearchResponse>('/api/bible/search', {
        q: clean,
        limit,
      }),
    );
  }

  /**
   * Resolves verse and multi-verse passage hit texts into [versionId] so search
   * results render in whichever Bible translation is currently active.
   */
  async resolveSearchHitsInVersion<
    T extends {
      bookNumber: number | null;
      bookName?: string | null;
      chapter: number | null;
      verse: number | null;
      endVerse?: number | null;
      reference?: string;
      text: string;
    },
  >(hits: readonly T[], versionId: string): Promise<T[]> {
    const targetVersion = versionId.trim().toLowerCase();
    if (!targetVersion || hits.length === 0) return [...hits];

    const uniqueChapters = new Map<string, { bookNumber: number; chapter: number }>();
    for (const hit of hits) {
      if (hit.bookNumber == null || hit.chapter == null) continue;
      const key = `${hit.bookNumber}:${hit.chapter}`;
      if (!uniqueChapters.has(key)) {
        uniqueChapters.set(key, { bookNumber: hit.bookNumber, chapter: hit.chapter });
      }
    }

    const chapterMap = new Map<string, BibleVerse[]>();
    await Promise.all(
      Array.from(uniqueChapters.entries()).map(async ([key, ref]) => {
        const verses = await this.fetchChapterVerses(
          targetVersion,
          ref.bookNumber,
          ref.chapter,
          false,
        );
        if (verses.length > 0) {
          chapterMap.set(key, verses);
        }
      }),
    );

    const localBooks = this.books();
    return hits.map((hit) => {
      if (hit.bookNumber == null || hit.chapter == null || hit.verse == null) {
        return hit;
      }
      const key = `${hit.bookNumber}:${hit.chapter}`;
      const verses = chapterMap.get(key);
      const localBookName =
        localBooks.find((b) => b.bookNumber === hit.bookNumber)?.name ??
        hit.bookName ??
        `Book ${hit.bookNumber}`;
      const endV = hit.endVerse;
      const localizedRef =
        endV != null && endV > hit.verse
          ? `${localBookName} ${hit.chapter}:${hit.verse}-${endV}`
          : `${localBookName} ${hit.chapter}:${hit.verse}`;

      if (!verses || verses.length === 0) {
        return { ...hit, bookName: localBookName, reference: localizedRef };
      }

      let resolvedText = '';
      if (endV != null && endV > hit.verse) {
        const range = verses.filter((v) => v.verse >= hit.verse! && v.verse <= endV);
        if (range.length > 0) {
          resolvedText = range.map((v) => `${v.verse}. ${v.text}`).join(' ');
        }
      } else {
        const match = verses.find((v) => v.verse === hit.verse);
        if (match?.text) {
          resolvedText = match.text;
        }
      }

      return {
        ...hit,
        bookName: localBookName,
        reference: localizedRef,
        text: resolvedText || hit.text,
      };
    });
  }

  setHighlight(verseNum: number, color: string | null, location = this.verseLocation()): void {
    const key = this.verseKeyFor(location.bookNumber, location.chapter, verseNum);
    const next = { ...this.highlights() };
    if (color) {
      next[key] = color;
    } else {
      delete next[key];
    }
    this.highlights.set(next);
    this.writeUserJson(KEY_HIGHLIGHTS, next);

    if (this.auth.isAuthenticated()) {
      this.itemsSync.enqueueItem({
        id: `bible_hl:${key}`,
        itemType: 'highlight',
        feature: 'bible',
        targetId: key,
        versionId: this.version(),
        book: location.bookName,
        chapter: location.chapter,
        verseStart: verseNum,
        verseEnd: verseNum,
        color,
        colorIndex: color ? (findSwatchByHex(color)?.index ?? null) : null,
        deleted: !color,
      });
    }
  }

  toggleBookmark(verse: BibleVerse, location = this.verseLocation()): void {
    const key = this.verseKeyFor(location.bookNumber, location.chapter, verse.verse);
    const existing = this.bookmarks();
    const removing = existing.some((b) => b.key === key);
    const next = removing
      ? existing.filter((b) => b.key !== key)
      : [
          {
            key,
            bookNumber: location.bookNumber,
            bookName: location.bookName,
            chapter: location.chapter,
            verse: verse.verse,
            text: verse.text,
            createdAt: new Date().toISOString(),
          },
          ...existing,
        ];
    this.bookmarks.set(next);
    this.writeUserJson(KEY_BOOKMARKS, next);

    if (this.auth.isAuthenticated()) {
      this.itemsSync.enqueueItem({
        id: `bible_bm:${key}`,
        itemType: 'bookmark',
        feature: 'bible',
        targetId: key,
        versionId: this.version(),
        book: location.bookName,
        chapter: location.chapter,
        verseStart: verse.verse,
        verseEnd: verse.verse,
        text: verse.text,
        payloadJson: JSON.stringify({ bookNumber: location.bookNumber }),
        deleted: removing,
      });
    }
  }

  isBookmarked(verseNum: number): boolean {
    const key = this.verseKey(verseNum);
    return this.bookmarks().some((b) => b.key === key);
  }

  saveNote(
    verseNum: number,
    text: string,
    location = this.verseLocation(),
    contextText?: string | null,
  ): void {
    const key = this.verseKeyFor(location.bookNumber, location.chapter, verseNum);
    const next = { ...this.notes() };
    const clean = text.trim();
    if (clean) {
      next[key] = clean;
    } else {
      delete next[key];
    }
    this.notes.set(next);
    this.writeUserJson(KEY_NOTES, next);

    if (this.auth.isAuthenticated()) {
      this.itemsSync.enqueueItem({
        id: `bible_note:${key}`,
        itemType: 'note',
        feature: 'bible',
        targetId: key,
        versionId: this.version(),
        book: location.bookName,
        chapter: location.chapter,
        verseStart: verseNum,
        verseEnd: verseNum,
        text: clean,
        ...(contextText !== undefined ? { contextText } : {}),
        deleted: !clean,
      });
    }
  }

  private saveState(): void {
    this.writeJson(KEY_STATE, {
      version: this.version(),
      bookNumber: this.bookNumber(),
      chapter: this.chapter(),
    });
  }

  private readState(): {
    version?: string;
    bookNumber?: number;
    chapter?: number;
  } {
    return this.readJson(KEY_STATE, {});
  }

  private resolveRemoteRef(item: SyncUserItem): {
    bookNumber: number;
    chapter: number;
    verseStart: number;
    verseEnd: number;
  } | null {
    let bookNumber: number | null = null;
    if (item.payloadJson) {
      try {
        const parsed = JSON.parse(item.payloadJson) as { bookNumber?: unknown };
        const n = Number(parsed?.bookNumber);
        if (Number.isInteger(n) && n >= 1 && n <= 66) bookNumber = n;
      } catch {
        // ignore malformed payloadJson
      }
    }

    let chapter =
      typeof item.chapter === 'number' && Number.isInteger(item.chapter) && item.chapter > 0
        ? item.chapter
        : null;
    let verseStart =
      typeof item.verseStart === 'number' &&
      Number.isInteger(item.verseStart) &&
      item.verseStart > 0
        ? item.verseStart
        : null;
    let verseEnd =
      typeof item.verseEnd === 'number' && Number.isInteger(item.verseEnd) && item.verseEnd > 0
        ? item.verseEnd
        : null;

    if (bookNumber === null && item.book) {
      bookNumber = this.resolveBookNumber(item.book);
    }

    const rawTarget = item.targetId?.trim() ?? '';
    if (rawTarget && (bookNumber === null || chapter === null || verseStart === null)) {
      const colonParts = rawTarget.split(':');
      if (colonParts.length === 3) {
        const b = this.resolveBookNumber(colonParts[0]);
        const c = Number(colonParts[1]);
        const vMatch = colonParts[2].trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
        if (bookNumber === null && b !== null) bookNumber = b;
        if (chapter === null && Number.isInteger(c) && c > 0) chapter = c;
        if (vMatch) {
          const vs = Number(vMatch[1]);
          const ve = vMatch[2] ? Number(vMatch[2]) : null;
          if (verseStart === null && Number.isInteger(vs) && vs > 0) verseStart = vs;
          if (verseEnd === null && ve !== null && Number.isInteger(ve) && ve > 0) verseEnd = ve;
        }
      } else {
        const spaceMatch = rawTarget.match(/^(.+?)\s+(\d+):(\d+)(?:\s*[-–]\s*(\d+))?$/);
        if (spaceMatch) {
          const b = this.resolveBookNumber(spaceMatch[1]);
          const c = Number(spaceMatch[2]);
          const vs = Number(spaceMatch[3]);
          const ve = spaceMatch[4] ? Number(spaceMatch[4]) : null;
          if (bookNumber === null && b !== null) bookNumber = b;
          if (chapter === null && Number.isInteger(c) && c > 0) chapter = c;
          if (verseStart === null && Number.isInteger(vs) && vs > 0) verseStart = vs;
          if (verseEnd === null && ve !== null && Number.isInteger(ve) && ve > 0) verseEnd = ve;
        }
      }
    }

    if (bookNumber === null || chapter === null || verseStart === null) {
      return null;
    }
    const clampedEnd = verseEnd !== null && verseEnd >= verseStart ? verseEnd : verseStart;
    return { bookNumber, chapter, verseStart, verseEnd: clampedEnd };
  }

  private resolveHighlightColor(item: SyncUserItem): string {
    if (item.color) {
      return migrateLegacyWebHex(item.color);
    }
    if (
      typeof item.colorIndex === 'number' &&
      Number.isInteger(item.colorIndex) &&
      item.colorIndex >= 0 &&
      item.colorIndex < HIGHLIGHT_PALETTE.length
    ) {
      return HIGHLIGHT_PALETTE[item.colorIndex].hex;
    }
    return DEFAULT_HIGHLIGHT_HEX;
  }

  private applyRemoteBibleItems(remote: SyncUserItem[]): void {
    const pending = this.itemsSync.pendingItems();
    const mergedById = new Map<string, SyncUserItem>();
    for (const item of remote) {
      if (item.feature === 'bible') {
        mergedById.set(item.id, item);
      }
    }
    for (const op of Object.values(pending)) {
      if (op.feature === 'bible') {
        mergedById.set(op.id, op);
      }
    }
    if (mergedById.size === 0) return;

    const nextHl: Record<string, string> = {};
    const nextBm: BibleBookmark[] = [];
    const nextNotes: Record<string, string> = {};

    for (const item of mergedById.values()) {
      if (item.deleted) continue;
      const ref = this.resolveRemoteRef(item);
      if (item.itemType === 'highlight') {
        const color = this.resolveHighlightColor(item);
        if (ref) {
          const end = Math.min(ref.verseEnd, ref.verseStart + MAX_HIGHLIGHT_RANGE);
          for (let v = ref.verseStart; v <= end; v++) {
            nextHl[this.verseKeyFor(ref.bookNumber, ref.chapter, v)] = color;
          }
        } else {
          nextHl[item.targetId] = color;
        }
      } else if (item.itemType === 'note') {
        if (item.text) {
          const key = ref
            ? this.verseKeyFor(ref.bookNumber, ref.chapter, ref.verseStart)
            : item.targetId;
          nextNotes[key] = item.text;
        }
      } else if (item.itemType === 'bookmark') {
        const bookNumber = ref?.bookNumber ?? 1;
        const chapter = ref?.chapter ?? item.chapter ?? 1;
        const verse = ref?.verseStart ?? item.verseStart ?? 1;
        const key = ref ? this.verseKeyFor(bookNumber, chapter, verse) : item.targetId;
        nextBm.push({
          key,
          bookNumber,
          bookName: item.book || ENGLISH_BOOK_NAMES[bookNumber] || '',
          chapter,
          verse,
          text: item.text ?? '',
          createdAt: item.createdAt ?? item.updatedAt,
        });
      }
    }

    this.highlights.set(nextHl);
    this.writeUserJson(KEY_HIGHLIGHTS, nextHl);
    this.bookmarks.set(nextBm);
    this.writeUserJson(KEY_BOOKMARKS, nextBm);
    this.notes.set(nextNotes);
    this.writeUserJson(KEY_NOTES, nextNotes);
  }

  private readUserJson<T>(baseKey: string, fallback: T): T {
    const key = this.auth.isAuthenticated() ? this.itemsSync.userCacheKey(baseKey) : baseKey;
    return this.readJson(key, fallback);
  }

  private writeUserJson(baseKey: string, value: unknown): void {
    const key = this.auth.isAuthenticated() ? this.itemsSync.userCacheKey(baseKey) : baseKey;
    this.writeJson(key, value);
  }

  private readJson<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  private writeJson(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore
    }
  }
}
