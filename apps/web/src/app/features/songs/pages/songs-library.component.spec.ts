import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Song } from '../models/song.model';
import { SongsService } from '../services/songs.service';
import { SongsLibraryComponent } from './songs-library.component';

function makeSongs(count: number, lang = 'en'): Song[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${lang}-${i + 1}`,
    title: `Song ${i + 1}`,
    language: lang,
    verses: [`Verse ${i + 1}`],
    versesRoman: [],
  }));
}

describe('SongsLibraryComponent', () => {
  let fixture: ComponentFixture<SongsLibraryComponent>;
  let songsService: SongsService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SongsLibraryComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    songsService = TestBed.inject(SongsService);
    vi.spyOn(songsService, 'loadCatalog').mockResolvedValue([]);
    songsService.songs.set([...makeSongs(75, 'en'), ...makeSongs(10, 'ta')]);
    TestBed.flushEffects();
    fixture = TestBed.createComponent(SongsLibraryComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('resets visibleLimit back to 60 when query or pageLanguages changes', () => {
    const comp = fixture.componentInstance;
    comp.visibleLimit.set(120);
    expect(comp.visibleLimit()).toBe(120);

    comp.onSearchChange('Song');
    fixture.detectChanges();
    expect(comp.visibleLimit()).toBe(60);

    comp.visibleLimit.set(120);
    comp.pageLanguages.toggle('en');
    fixture.detectChanges();
    expect(comp.visibleLimit()).toBe(60);

    comp.visibleLimit.set(120);
    comp.resetFilters();
    fixture.detectChanges();
    expect(comp.pageLanguages.hasLocalSelection()).toBe(false);
    expect(comp.visibleLimit()).toBe(60);
  });

  it('uses LibraryLanguageChips with no dropdown or header lang-strip', () => {
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-language-dropdown')).toBeNull();
    expect(root.querySelector('.header-filters .lang-strip')).toBeNull();
    expect(root.querySelector('app-library-language-chips')).not.toBeNull();
  });

  it('shows a subtle loading hint while ensureFullCatalogForSearch is pending', async () => {
    let resolveSearch!: () => void;
    const pending = new Promise<void>((resolve) => {
      resolveSearch = resolve;
    });
    vi.spyOn(songsService, 'ensureFullCatalogForSearch').mockReturnValue(pending);

    const comp = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.search-hint')).toBeNull();

    comp.onSearchChange('grace');
    fixture.detectChanges();
    expect(comp.searchingFullCatalog()).toBe(true);
    expect(root.querySelector('.search-hint')?.textContent).toContain(
      'Loading full lyrics for search',
    );

    resolveSearch();
    await pending;
    await Promise.resolve();
    fixture.detectChanges();

    expect(comp.searchingFullCatalog()).toBe(false);
    expect(root.querySelector('.search-hint')).toBeNull();
  });

  it('renders Refresh songs button disabled while loading and reloads catalog on click', () => {
    const loadSpy = vi.spyOn(songsService, 'loadCatalog').mockResolvedValue([]);
    const root = fixture.nativeElement as HTMLElement;
    const refreshBtn = root.querySelector(
      'button[aria-label="Refresh songs"]',
    ) as HTMLButtonElement;
    expect(refreshBtn).toBeTruthy();
    expect(refreshBtn.disabled).toBe(false);

    refreshBtn.click();
    expect(loadSpy).toHaveBeenCalledWith(true);

    songsService.loading.set(true);
    fixture.detectChanges();
    expect(refreshBtn.disabled).toBe(true);
  });

  it('shows query-specific empty message when search returns no matches', () => {
    const comp = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;

    comp.onSearchChange('zzz-nonexistent');
    fixture.detectChanges();

    expect(root.querySelector('ca-empty-state h3')?.textContent?.trim()).toBe(
      'No songs found for "zzz-nonexistent".',
    );
  });
});
