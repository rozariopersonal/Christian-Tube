import {
  SelectedBibleVerse,
  toggleVerse,
  verseSelectionKey,
  verseSelectionText,
} from '../models/bible-verse-selection';
import { Injectable, computed, inject, signal } from '@angular/core';
import { contrastColorFor } from '../../../shared/ui/highlight-palette';
import {
  BIBLE_VERSIONS,
  BibleVerse,
  BibleVersionInfo,
  getVersionAttributionNotice,
} from '../models/bible.model';
import { BibleService } from './bible.service';
import { resolveBibleSelection } from '../models/bible-selection-resolver';

@Injectable()
export class BibleReaderStateService {
  private readonly bible = inject(BibleService);

  readonly selection = signal<readonly SelectedBibleVerse[]>([]);
  readonly selectedKeys = computed(() => new Set(this.selection().map(verseSelectionKey)));
  readonly selectedVerse = computed(() => this.selection().at(-1) ?? null);
  readonly singleVerse = computed(() =>
    this.selection().length === 1 ? this.selectedVerse() : null,
  );

  private readonly currentSingleVerse = computed(() => {
    const v = this.singleVerse();
    return v?.bookNumber === this.bible.bookNumber() && v.chapter === this.bible.chapter()
      ? v
      : null;
  });

  readonly activeVersionInfo = computed<BibleVersionInfo>(
    () =>
      BIBLE_VERSIONS.find((v) => v.id === this.bible.version()) ?? {
        id: this.bible.version(),
        label: this.bible.version().toUpperCase(),
        fullName: this.bible.version().toUpperCase(),
        language: '',
      },
  );

  readonly activeVersionAttribution = computed(() =>
    getVersionAttributionNotice(this.activeVersionInfo()),
  );

  readonly selectedCrossRefs = computed(() => {
    const v = this.currentSingleVerse()?.verse;
    if (!v) return [];
    return this.bible.crossRefs().find((x) => x.v === v)?.refs ?? [];
  });

  readonly selectedStudyTerms = computed(() => {
    const v = this.currentSingleVerse()?.verse;
    if (!v) return [];
    return this.bible.study()?.terms?.filter((t) => t.reference?.verse === v) ?? [];
  });

  readonly studyCountMap = computed(() => {
    const map = new Map<number, number>();
    for (const term of this.bible.study()?.terms ?? []) {
      const v = term.reference?.verse;
      if (v) {
        map.set(v, (map.get(v) ?? 0) + 1);
      }
    }
    return map;
  });

  readonly crossRefCountMap = computed(() => {
    const map = new Map<number, number>();
    for (const entry of this.bible.crossRefs()) {
      if (entry.v && entry.refs?.length) {
        map.set(entry.v, entry.refs.length);
      }
    }
    return map;
  });

  toggleSelectVerse(v: SelectedBibleVerse): void {
    this.selection.update((selection) => toggleVerse(selection, v));
  }

  clearSelection(): void {
    this.selection.set([]);
  }

  resolveSelectionForVersion(previous: readonly SelectedBibleVerse[]): Promise<SelectedBibleVerse[]> {
    const version = this.bible.version();
    const book = this.bible.bookNumber();
    const chapter = this.bible.chapter();
    const verses = this.bible.verses();
    const hasFallback = !!this.bible.fallbackNotice();
    return resolveBibleSelection(previous, (b, c) =>
      b === book && c === chapter && !hasFallback
        ? Promise.resolve(verses)
        : this.bible.fetchChapterVerses(version, b, c),
      (b) => this.bible.bookNameForNumber(b));
  }

  highlightColorFor(verseNum: number, location = this.bible.verseLocation()): string | null {
    return (
      this.bible.highlights()[
        this.bible.verseKeyFor(location.bookNumber, location.chapter, verseNum)
      ] ?? null
    );
  }

  highlightFor(verseNum: number, location = this.bible.verseLocation()): string {
    const color = this.highlightColorFor(verseNum, location);
    return color ? `${color}55` : 'transparent';
  }

  highlightForegroundFor(verseNum: number, location = this.bible.verseLocation()): string | null {
    const color = this.highlightColorFor(verseNum, location);
    return color ? contrastColorFor(color) : null;
  }

  isBookmarked(verseNum: number, location = this.bible.verseLocation()): boolean {
    const key = this.bible.verseKeyFor(location.bookNumber, location.chapter, verseNum);
    return this.bible.bookmarks().some((b) => b.key === key);
  }

  noteFor(verseNum: number, location = this.bible.verseLocation()): string | undefined {
    return this.bible.notes()[
      this.bible.verseKeyFor(location.bookNumber, location.chapter, verseNum)
    ];
  }

  copySelected(): void {
    if (!this.selection().length) return;
    void navigator.clipboard?.writeText(verseSelectionText(this.selection(), this.bible.version()));
  }

  async loadVersesForChapter(bookNum: number, chapter: number): Promise<BibleVerse[]> {
    if (bookNum === this.bible.bookNumber() && chapter === this.bible.chapter()) {
      return this.bible.verses();
    }
    return this.bible.fetchChapterVerses(this.bible.version(), bookNum, chapter);
  }
}
