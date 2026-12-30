import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ReleaseDataService } from '../../core/api/release-data.service';
import { CaToastService } from '../../shared/ui/feedback/ca-toast.service';
import {
  LANGUAGE_TO_BIBLE_VERSIONS,
  getVersionsForLanguages,
} from '../bible/models/bible.model';
import { OnlineBibleService } from '../bible/services/online-bible.service';
import {
  WordsAppearanceState,
  computeDynamicQuotePx,
  countActiveFilters,
  resolveCardAppearance,
} from './models/words-feed.model';
import { WordsFilterDrawerComponent } from './components/words-filter-drawer.component';
import { WordsSavedDrawerComponent } from './components/words-saved-drawer.component';
import { WordsStyleDrawerComponent } from './components/words-style-drawer.component';
import {
  BACKGROUND_PRESETS,
  getFontsForLanguage,
  getLanguageForVersion,
  getPreset,
  resolvePresetCssBackground,
} from './models/words-theme.catalog';
import { WordsFeedComponent } from './pages/words-feed.component';
import { WordsFeedService } from './services/words-feed.service';
import { WordsPreferencesService } from './services/words-preferences.service';

const MOCK_SCRIPTURES = [
  {
    bookNumber: 19,
    bookName: 'Psalms',
    chapter: 23,
    startVerse: 1,
    endVerse: 1,
    referenceLabel: 'Psalms 23:1',
    category: 'comfort',
    tags: ['comfort', 'promises'],
    backgroundPreset: 'mountain_dawn',
  },
  {
    bookNumber: 43,
    bookName: 'John',
    chapter: 3,
    startVerse: 16,
    endVerse: 16,
    referenceLabel: 'John 3:16',
    category: 'salvation',
    tags: ['faith', 'hope'],
    backgroundPreset: 'ocean_calm',
    verseMappings: {
      kjv: { bookNumber: 43, chapter: 3, startVerse: 16, endVerse: 16 },
    },
  },
  {
    bookNumber: 45,
    bookName: 'Romans',
    chapter: 8,
    startVerse: 28,
    endVerse: 28,
    referenceLabel: 'Romans 8:28',
    category: 'courage',
    tags: ['courage', 'promises'],
    backgroundPreset: 'true_minimalist',
  },
];

describe('Web Word Feed Feature', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [WordsFeedComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();
  });

  it('resolves theme-aware presets, legacy aliases, and language fonts', () => {
    expect(BACKGROUND_PRESETS.length).toBe(10);
    expect(getPreset('mountain_dawn').id).toBe('gradient_celestial_dawn');
    expect(getPreset('ocean_calm').id).toBe('gradient_living_waters');

    const minimal = getPreset('true_minimalist');
    expect(resolvePresetCssBackground(minimal, true)).toBe('#000000');
    expect(resolvePresetCssBackground(minimal, false)).toBe('#FFFFFF');

    expect(getLanguageForVersion('taobvsi')).toBe('tam');
    expect(getLanguageForVersion('hin_irv')).toBe('hin');
    expect(getLanguageForVersion('kjv')).toBe('en');

    expect(getFontsForLanguage('tam').some((f) => f.id === 'MuktaMalar')).toBe(true);
    expect(getFontsForLanguage('en').some((f) => f.id === 'Playfair')).toBe(true);
  });

  it('maps language preferences to Bible versions and caps dropdown selections at 3', () => {
    expect(LANGUAGE_TO_BIBLE_VERSIONS['ta']).toEqual(['taobvsi', 'tam_tcv']);
    expect(LANGUAGE_TO_BIBLE_VERSIONS['en']).toContain('nasb');
    expect(LANGUAGE_TO_BIBLE_VERSIONS['en']).toContain('niv');

    const taOnly = getVersionsForLanguages(['ta']);
    expect(taOnly.preferred.map((v) => v.id)).toEqual(['taobvsi', 'tam_tcv']);
    expect(taOnly.others.some((v) => v.id === 'kjv')).toBe(true);

    const prefs = TestBed.inject(WordsPreferencesService);
    prefs.setVersion('nasb');
    prefs.toggleVersionSelection('kjv');
    prefs.toggleVersionSelection('web');
    prefs.toggleVersionSelection('asv'); // replaces last comparison, stays at 3 total
    expect(prefs.selectedVersions()).toEqual(['nasb', 'kjv', 'asv']);

    prefs.promoteVersionToPrimary('kjv');
    expect(prefs.selectedVersions()[0]).toBe('kjv');
    expect(prefs.selectedVersions().length).toBe(3);
  });

  it('counts active filters and persists per-language preferences & bookmarks', () => {
    expect(
      countActiveFilters({
        readingOrder: 'daily',
        activeTopic: 'daily',
        testamentFilter: 'all',
        bookNumberFilter: null,
        selectedCategories: [],
        selectedTags: [],
      }),
    ).toBe(0);

    expect(
      countActiveFilters({
        readingOrder: 'random',
        activeTopic: 'daily',
        testamentFilter: 'nt',
        bookNumberFilter: 43,
        selectedCategories: ['faith'],
        selectedTags: ['hope', 'promises'],
      }),
    ).toBe(6);

    const prefs = TestBed.inject(WordsPreferencesService);
    prefs.setVersion('kjv');
    prefs.setFontScale(1.3);
    expect(prefs.appearance().fontSizeScale).toBe(1.3);

    prefs.setVersion('taobvsi');
    expect(prefs.appearance().fontSizeScale).toBe(1.0);
    expect(prefs.appearance().activeFontFamily).toBe('MuktaMalar');

    const savedNow = prefs.toggleSave({
      id: '43_3_16_16',
      bookNumber: 43,
      bookName: 'John',
      chapter: 3,
      startVerse: 16,
      referenceLabel: 'John 3:16',
    });
    expect(savedNow).toBe(true);
    expect(prefs.isSaved('43_3_16_16')).toBe(true);
  });

  it('filters, sorts canonically, and hydrates primary + comparison versions', async () => {
    const releases = TestBed.inject(ReleaseDataService);
    const online = TestBed.inject(OnlineBibleService);
    const prefs = TestBed.inject(WordsPreferencesService);
    const service = TestBed.inject(WordsFeedService);

    prefs.setVersion('nasb');
    prefs.addComparisonVersion('kjv');
    prefs.addComparisonVersion('web');

    vi.spyOn(releases, 'getJson').mockImplementation(async (path: string) => {
      if (path === 'words_feed/manifest.json') {
        return { totalItems: 3, topTopics: [] };
      }
      if (path === 'scriptures.json') {
        return MOCK_SCRIPTURES;
      }
      if (path === 'bibles/kjv/43/3.json') {
        return [{ verse: 16, text: 'For God so loved the world (KJV)' }];
      }
      if (path === 'bibles/web/43/3.json') {
        return [{ verse: 16, text: 'For God so loved the world (WEB)' }];
      }
      if (path === 'bibles/kjv/45/8.json') {
        return [{ verse: 28, text: 'And we know that all things (KJV)' }];
      }
      if (path === 'bibles/web/45/8.json') {
        return [{ verse: 28, text: 'We know that all things (WEB)' }];
      }
      return [];
    });

    vi.spyOn(online, 'fetchChapter').mockImplementation(async (_v, book, ch) => {
      if (book === 43 && ch === 3) {
        return [{ verse: 16, text: 'For God so loved the world (NASB)' }];
      }
      if (book === 45 && ch === 8) {
        return [{ verse: 28, text: 'And we know that God causes (NASB)' }];
      }
      return [];
    });

    await service.applyFilterState({
      readingOrder: 'canonical',
      activeTopic: 'daily',
      testamentFilter: 'nt',
      bookNumberFilter: null,
      selectedCategories: [],
      selectedTags: [],
    });

    const items = service.items();
    expect(items.length).toBe(2);
    expect(items[0].referenceLabel).toBe('John 3:16');
    expect(items[0].verseText).toBe('For God so loved the world (NASB)');
    expect(items[0].comparisons).toEqual([
      { version: 'kjv', text: 'For God so loved the world (KJV)' },
      { version: 'web', text: 'For God so loved the world (WEB)' },
    ]);
    expect(items[1].referenceLabel).toBe('Romans 8:28');
  });

  it('keeps the latest version when an older request finishes last', async () => {
    const releases = TestBed.inject(ReleaseDataService);
    const prefs = TestBed.inject(WordsPreferencesService);
    const service = TestBed.inject(WordsFeedService);
    service.items.set([{ ...MOCK_SCRIPTURES[1], id: 'john', verseText: 'KJV', resolvedVersion: 'kjv' }]);

    let finishWeb!: (verses: { verse: number; text: string }[]) => void;
    vi.spyOn(releases, 'getJson').mockImplementation((path: string) => {
      if (path.includes('/web/')) return new Promise((resolve) => { finishWeb = resolve; });
      return Promise.resolve([{ verse: 16, text: 'ASV' }]);
    });
    prefs.setVersion('web');
    const older = service.rehydrateVersion(0);
    prefs.setVersion('asv');
    await service.rehydrateVersion(0);
    finishWeb([{ verse: 16, text: 'WEB' }]);
    await older;
    expect(service.items()[0].resolvedVersion).toBe('asv');
    expect(service.items()[0].verseText).toBe('ASV');
  });

  it('renders WordsFeedComponent and supports stepping font scale & bookmarks', async () => {
    const releases = TestBed.inject(ReleaseDataService);
    const prefs = TestBed.inject(WordsPreferencesService);
    prefs.setVersion('kjv');

    vi.spyOn(releases, 'getJson').mockImplementation(async (path: string) => {
      if (path === 'words_feed/manifest.json') {
        return { totalItems: 1, topTopics: [{ slug: 'faith', name: 'Faith', count: 1 }] };
      }
      if (path === 'words_feed/daily.json') {
        return [MOCK_SCRIPTURES[1]];
      }
      if (path === 'bibles/kjv/43/3.json') {
        return [{ verse: 16, text: 'For God so loved the world' }];
      }
      return [];
    });

    const fixture = TestBed.createComponent(WordsFeedComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    await comp.words.initialize();
    fixture.detectChanges();

    expect(comp.currentItem()?.referenceLabel).toBe('John 3:16');
    expect(comp.currentItem()?.verseText).toBe('For God so loved the world');

    comp.stepFont(0.1);
    expect(prefs.appearance().fontSizeScale).toBe(1.1);

    comp.toggleSave(comp.currentItem()!);
    expect(comp.currentItem()?.isSaved).toBe(true);
  });

  it('resolves per-card appearance overrides and clears them when applying to all', () => {
    const defaults: WordsAppearanceState = {
      activeVersionId: 'kjv',
      comparisonVersionIds: [],
      fontSizeScale: 1.0,
      activeFontFamily: 'Playfair',
      textColorHex: '#FFFFFF',
      isBold: false,
      isItalic: false,
      textAlign: 'center',
      backgroundPreset: 'gradient_celestial_dawn',
    };

    const item = {
      ...MOCK_SCRIPTURES[1],
      id: 'override-card',
      appearanceOverrides: {
        fontSizeScale: 1.3,
        activeFontFamily: 'Lora',
        textColorHex: '#F59E0B',
        isBold: true,
        isItalic: true,
        textAlign: 'left' as const,
        backgroundPreset: 'obsidian_slate',
      },
    };

    expect(resolveCardAppearance(item, defaults)).toEqual({
      ...defaults,
      fontSizeScale: 1.3,
      activeFontFamily: 'Lora',
      textColorHex: '#F59E0B',
      isBold: true,
      isItalic: true,
      textAlign: 'left',
      backgroundPreset: 'obsidian_slate',
    });

    const fixture = TestBed.createComponent(WordsFeedComponent);
    const comp = fixture.componentInstance;
    const prefs = TestBed.inject(WordsPreferencesService);
    prefs.setVersion('kjv');
    prefs.setFontScale(1.2);
    comp.words.items.set([
      { ...MOCK_SCRIPTURES[0], id: 'card-1', verseText: 'The Lord is my shepherd.' },
      { ...MOCK_SCRIPTURES[1], id: 'card-2', verseText: 'For God so loved the world.' },
    ]);

    comp.onCardStyleUpdated({
      appearanceOverrides: { fontSizeScale: 1.4, isBold: true, textAlign: 'right' },
    });
    expect(comp.cardAppearance().fontSizeScale).toBe(1.4);
    expect(comp.cardAppearance().isBold).toBe(true);
    expect(comp.cardAppearance().textAlign).toBe('right');
    expect(prefs.appearance().fontSizeScale).toBe(1.2);
    expect(prefs.appearance().isBold).toBe(false);

    comp.resetFontScale();
    expect(comp.cardAppearance().fontSizeScale).toBe(1.0);
    expect(prefs.appearance().fontSizeScale).toBe(1.0);

    comp.onCardStyleUpdated({
      appearanceOverrides: { isBold: undefined, textAlign: undefined },
    });
    expect(comp.currentItem()?.appearanceOverrides).toBeUndefined();
  });

  it('computes dynamic quote typography for short, long, Indic, and comparison verses', () => {
    const shortPx = computeDynamicQuotePx('Jesus wept.', 1.0);
    const mediumPx = computeDynamicQuotePx(
      'The Lord is my shepherd; I shall not want. He maketh me to lie down in green pastures and leadeth me beside still waters.',
      1.0,
    );
    const longPx = computeDynamicQuotePx(
      'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life. For God sent not his Son into the world to condemn the world; but that the world through him might be saved. '.repeat(2),
      1.0,
    );
    expect(shortPx).toBeGreaterThan(mediumPx);
    expect(mediumPx).toBeGreaterThan(longPx);

    const latinSameLen = 'a '.repeat(15).trim();
    const tamilDense = 'கர்த்தர் என் மேய்ப்பராயிருக்கிறார் நான் தாழ்ச்சியடையேன் அவர் என்னைப் புல்லுள்ள இடங்களில் மேய்த்து அமர்ந்த தண்ணீர்கள் அண்டையில் என்னைக் கொண்டுபோய்விடுகிறார்';
    const tamilPx = computeDynamicQuotePx(tamilDense, 1.0);
    const latinEquivPx = computeDynamicQuotePx(
      'a'.repeat(tamilDense.length),
      1.0,
    );
    expect(tamilPx).toBeLessThan(latinEquivPx);
    expect(computeDynamicQuotePx(latinSameLen, 1.0, { isComparing: true })).toBeLessThan(
      computeDynamicQuotePx(latinSameLen, 1.0),
    );
    expect(computeDynamicQuotePx('Jesus wept.', 1.5)).toBeGreaterThan(shortPx);
  });

  it('routes Style Studio controls through applyToAll and updates live preview', () => {
    const prefs = TestBed.inject(WordsPreferencesService);
    prefs.setVersion('kjv');
    prefs.setFontScale(1.0);

    const fixture = TestBed.createComponent(WordsStyleDrawerComponent);
    const drawer = fixture.componentInstance;
    fixture.componentRef.setInput('card', {
      ...MOCK_SCRIPTURES[1],
      id: 'john-card',
      verseText: 'For God so loved the world.',
    });

    const emitted: unknown[] = [];
    drawer.cardUpdated.subscribe((e) => emitted.push(e));
    drawer.applyToAll.set(false);
    fixture.detectChanges();

    drawer.toggleBold();
    drawer.toggleItalic();
    drawer.setAlign('left');
    drawer.selectColor('#F59E0B');
    drawer.selectFont('Lora');
    drawer.selectPreset('obsidian_slate');
    drawer.onScaleInput({ target: { value: '1.3' } } as unknown as Event);
    drawer.onScalePercent(140);
    drawer.applyToAll.set(true);
    drawer.onScalePercent(120);

    expect(prefs.appearance().isBold).toBe(false);
    expect(prefs.appearance().isItalic).toBe(false);
    expect(prefs.appearance().fontSizeScale).toBe(1.2);
    expect(emitted.length).toBe(9);

    const preview = fixture.nativeElement.querySelector('.mini-preview') as HTMLElement | null;
    expect(preview).not.toBeNull();
    expect(preview?.textContent).toContain('For God so loved the world.');

    const slider = fixture.nativeElement.querySelector('input[type="range"]') as HTMLInputElement;
    expect(slider.getAttribute('aria-label')).toBe('Quote font size scale');
    expect(slider.getAttribute('aria-valuetext')).toBe('100%');
    const thisCardBtn = Array.from(
      fixture.nativeElement.querySelectorAll(
        'ca-segmented-control button[role="radio"]',
      ) as NodeListOf<HTMLButtonElement>,
    )[1];
    expect(thisCardBtn.getAttribute('aria-checked')).toBe('true');
  });

  it('exposes ARIA pressed states and empty book search feedback in WordsFilterDrawerComponent', () => {
    const fixture = TestBed.createComponent(WordsFilterDrawerComponent);
    const drawer = fixture.componentInstance;
    fixture.componentRef.setInput('currentFilter', {
      readingOrder: 'canonical',
      activeTopic: 'daily',
      testamentFilter: 'nt',
      bookNumberFilter: null,
      selectedCategories: ['comfort'],
      selectedTags: ['faith'],
    });
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.order-card.active')?.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('.seg-btn.is-active')?.getAttribute('aria-checked')).toBe('true');
    const segBtns = Array.from(
      root.querySelectorAll('.seg-btn') as NodeListOf<HTMLButtonElement>,
    ).map((b) => b.textContent?.replace(/^check/, '').trim());
    expect(segBtns).toEqual(['All (66)', 'Old Testament (39)', 'New Testament (27)']);

    drawer.bookQuery.set('zzzz-no-book');
    fixture.detectChanges();
    const empty = root.querySelector('.book-empty');
    expect(empty?.getAttribute('role')).toBe('status');
    expect(empty?.textContent).toContain('No books match');

    root.querySelector<HTMLButtonElement>('.chip-grid ca-chip button.chip-main')?.click();
    root.querySelector<HTMLButtonElement>('.sheet-footer ca-button:last-child button')?.click();
  });

  it('falls back to scriptures.json for topic chips, daily feed, and missing topic files', async () => {
    const releases = TestBed.inject(ReleaseDataService);
    const prefs = TestBed.inject(WordsPreferencesService);
    const service = TestBed.inject(WordsFeedService);
    prefs.setVersion('kjv');

    vi.spyOn(releases, 'getJson').mockImplementation(async (path: string) => {
      if (path === 'words_feed/manifest.json') {
        throw new Error('404 manifest missing');
      }
      if (path === 'words_feed/daily.json') {
        throw new Error('404 daily missing');
      }
      if (path === 'words_feed/topics/courage.json') {
        throw new Error('404 topic missing');
      }
      if (path === 'words_feed/topics/salvation.json') {
        return [];
      }
      if (path === 'scriptures.json') {
        return MOCK_SCRIPTURES;
      }
      if (path === 'bibles/kjv/19/23.json') {
        return [{ verse: 1, text: 'The Lord is my shepherd.' }];
      }
      if (path === 'bibles/kjv/43/3.json') {
        return [{ verse: 16, text: 'For God so loved the world.' }];
      }
      if (path === 'bibles/kjv/45/8.json') {
        return [{ verse: 28, text: 'All things work together for good.' }];
      }
      return [];
    });

    await service.initialize();
    expect(service.availableTopics().length).toBeGreaterThan(0);
    expect(service.availableTopics().some((t) => t.slug === 'comfort')).toBe(true);
    expect(service.availableTopics().some((t) => t.slug === 'courage')).toBe(true);
    expect(service.items().length).toBe(3);

    await service.selectTopic('courage');
    expect(service.items().map((i) => i.referenceLabel)).toEqual(['Romans 8:28']);

    await service.selectTopic('salvation');
    expect(service.items().map((i) => i.referenceLabel)).toEqual(['John 3:16']);
  });

  it('supports Saved Verses drawer search, selection, removal, and two-step clear', async () => {
    const prefs = TestBed.inject(WordsPreferencesService);
    const savedA = {
      ...MOCK_SCRIPTURES[0],
      id: '19_23_1_1',
      verseText: 'The Lord is my shepherd.',
      resolvedVersion: 'kjv',
      isSaved: true,
    };
    const savedB = {
      ...MOCK_SCRIPTURES[1],
      id: '43_3_16_16',
      verseText: 'For God so loved the world.',
      resolvedVersion: 'kjv',
      isSaved: true,
    };

    prefs.toggleSave(savedA);
    prefs.toggleSave(savedB);
    expect(prefs.savedCards().length).toBe(2);

    const fixture = TestBed.createComponent(WordsSavedDrawerComponent);
    const drawer = fixture.componentInstance;
    fixture.componentRef.setInput('savedCards', prefs.savedCards());
    fixture.componentRef.setInput('activeCardId', '43_3_16_16');

    const selected: string[] = [];
    const opened: string[] = [];
    const removed: string[] = [];
    let clearedCount = 0;
    let browseAllCount = 0;

    drawer.selected.subscribe((item) => selected.push(item.id));
    drawer.openInBible.subscribe((item) => opened.push(item.id));
    drawer.removed.subscribe((item) => removed.push(item.id));
    drawer.cleared.subscribe(() => clearedCount++);
    drawer.browseAll.subscribe(() => browseAllCount++);

    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.saved-row').length).toBe(2);
    expect(
      fixture.nativeElement.querySelector('.saved-row.active .saved-main')?.getAttribute('aria-current'),
    ).toBe('true');

    drawer.query.set('shepherd');
    fixture.detectChanges();
    expect(drawer.filteredCards().map((c) => c.id)).toEqual(['19_23_1_1']);
    expect(fixture.nativeElement.querySelectorAll('.saved-row').length).toBe(1);

    drawer.query.set('no-match-zz');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.saved-row').length).toBe(0);
    (fixture.nativeElement.querySelector('.empty-state ca-button button') as HTMLButtonElement | null)?.click();
    fixture.detectChanges();
    expect(drawer.query()).toBe('');
    expect(fixture.nativeElement.querySelectorAll('.saved-row').length).toBe(2);

    drawer.query.set('shepherd');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.saved-main') as HTMLButtonElement).click();
    expect(selected).toEqual(['19_23_1_1']);

    const openBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Open Psalms 23:1 in Bible"]',
    ) as HTMLButtonElement;
    const removeBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Remove Psalms 23:1"]',
    ) as HTMLButtonElement;
    openBtn.click();
    removeBtn.click();
    expect(opened).toEqual(['19_23_1_1']);
    expect(removed).toEqual(['19_23_1_1']);

    const toast = TestBed.inject(CaToastService);
    const toastSpy = vi.spyOn(toast, 'show');
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    });
    try {
      const copyBtn = fixture.nativeElement.querySelector(
        'button[aria-label="Copy Psalms 23:1"]',
      ) as HTMLButtonElement;
      const shareBtn = fixture.nativeElement.querySelector(
        'button[aria-label="Share Psalms 23:1"]',
      ) as HTMLButtonElement;
      expect(copyBtn).toBeTruthy();
      expect(shareBtn).toBeTruthy();

      copyBtn.click();
      await Promise.resolve();
      await Promise.resolve();
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText.mock.calls[0][0]).toContain('Psalms 23:1');
      expect(toastSpy).toHaveBeenCalledWith('Scripture copied to clipboard', 'success');

      shareBtn.click();
      await Promise.resolve();
      await Promise.resolve();
      expect(writeText).toHaveBeenCalledTimes(2);
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        delete (navigator as { clipboard?: unknown }).clipboard;
      }
      if (originalShare) {
        Object.defineProperty(navigator, 'share', originalShare);
      } else {
        delete (navigator as { share?: unknown }).share;
      }
    }

    const findFooterButton = (label: string): HTMLButtonElement => {
      const btn = Array.from(
        fixture.nativeElement.querySelectorAll('.footer-btns button') as NodeListOf<HTMLButtonElement>,
      ).find((el) => el.textContent?.trim() === label);
      expect(btn).toBeTruthy();
      return btn!;
    };

    findFooterButton('Browse Saved Deck').click();
    expect(browseAllCount).toBe(1);

    findFooterButton('Clear All').click();
    fixture.detectChanges();
    expect(drawer.confirmingClear()).toBe(true);
    findFooterButton('Confirm Clear').click();
    expect(clearedCount).toBe(1);
    expect(drawer.confirmingClear()).toBe(false);

    expect(prefs.removeSaved('19_23_1_1')).toBe(true);
    expect(prefs.removeSaved('nonexistent')).toBe(false);
    expect(prefs.savedCards().length).toBe(1);

    prefs.clearSavedCards();
    expect(prefs.savedCards()).toEqual([]);
  });

  it('wires topic chips and saved verses manager actions on WordsFeedComponent', async () => {
    const releases = TestBed.inject(ReleaseDataService);
    const prefs = TestBed.inject(WordsPreferencesService);
    prefs.setVersion('kjv');

    vi.spyOn(releases, 'getJson').mockImplementation(async (path: string) => {
      if (path === 'words_feed/manifest.json') {
        return {
          totalItems: 2,
          topTopics: [
            { slug: 'comfort', name: 'Comfort', count: 1 },
            { slug: 'salvation', name: 'Salvation', count: 1 },
          ],
        };
      }
      if (path === 'words_feed/daily.json') {
        return [MOCK_SCRIPTURES[0], MOCK_SCRIPTURES[1]];
      }
      if (path === 'words_feed/topics/salvation.json') {
        throw new Error('missing topic');
      }
      if (path === 'scriptures.json') {
        return MOCK_SCRIPTURES;
      }
      if (path === 'bibles/kjv/19/23.json') {
        return [{ verse: 1, text: 'The Lord is my shepherd.' }];
      }
      if (path === 'bibles/kjv/43/3.json') {
        return [{ verse: 16, text: 'For God so loved the world.' }];
      }
      return [];
    });

    const fixture = TestBed.createComponent(WordsFeedComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    await comp.words.initialize();
    fixture.detectChanges();

    const chips = fixture.nativeElement.querySelectorAll('.topic-chip');
    expect(chips.length).toBe(3); // Daily + Comfort + Salvation

    const comfortChipBtn = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'ca-chip.topic-chip button.chip-main',
    )[1];
    comfortChipBtn?.click();
    await Promise.resolve();
    fixture.detectChanges();

    const firstItem = comp.words.items()[0];
    const secondItem = comp.words.items()[1];
    prefs.toggleSave(firstItem);
    prefs.toggleSave(secondItem);
    comp.words.syncSavedFlags();

    await comp.onSavedSelected(secondItem);
    expect(comp.activeIndex()).toBe(1);

    await comp.onSavedRemoved(secondItem);
    expect(prefs.isSaved(secondItem.id)).toBe(false);

    await comp.onSavedCleared();
    expect(prefs.savedCards().length).toBe(0);

    // Exercise Open in Bible CTA, empty state Browse Daily Word, and error Retry
    const { Router } = await import('@angular/router');
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    comp.openInBible(firstItem);
    comp.words.error.set('Temporary fetch error');
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.status-msg ca-button button')?.click();
    comp.words.error.set(null);

    const emptyDrawerFix = TestBed.createComponent(WordsSavedDrawerComponent);
    emptyDrawerFix.componentRef.setInput('savedCards', []);
    let emptyClosed = false;
    emptyDrawerFix.componentInstance.closed.subscribe(() => (emptyClosed = true));
    emptyDrawerFix.detectChanges();
    (emptyDrawerFix.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.empty-cta button')
      ?.click();
    expect(emptyClosed).toBe(true);
  });
});
