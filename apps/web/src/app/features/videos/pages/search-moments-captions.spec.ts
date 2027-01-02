import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { Video } from '../models/video.model';
import { SermonMoment, SermonRagService } from '../services/sermon-rag.service';
import { VideoLibraryService } from '../services/video-library.service';
import { VideoService } from '../services/video.service';
import { SearchComponent } from './search.component';

const moment = {
  id: 'chunk',
  videoId: 'aaaaaaaaaaa',
  title: 'Sermon',
  speaker: 'Speaker',
  startSeconds: 15,
  endSeconds: 45,
  score: 0.9,
  text: 'Grace',
  tier: 'best',
} satisfies SermonMoment;

describe('SearchComponent Videos & Moments Parity', () => {
  const search = vi.fn<(query: string) => Promise<SermonMoment[]>>();
  const recordResultClick = vi.fn();
  const launch = vi.fn();
  const searchVideos = vi.fn<VideoService['searchVideos']>();
  const tracks = vi.fn();
  const saved = vi.fn();
  const cleared = vi.fn();
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(() => {
    localStorage.removeItem('ct_web_recent_searches_moments_v1');
    search.mockReset().mockResolvedValue([moment]);
    recordResultClick.mockReset();
    launch.mockReset();
    searchVideos.mockReset().mockResolvedValue([]);
    saved.mockReset();
    cleared.mockReset();
    params = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params } },
        { provide: VideoService, useValue: { searchVideos } },
        {
          provide: VideoLibraryService,
          useValue: {
            recentSearches: () => ['peace', 'hope'],
            addRecentSearch: saved,
            removeRecentSearch: vi.fn(),
            clearRecentSearches: cleared,
            queue: () => [],
            autoplay: () => false,
            isWatched: () => false,
            isInProgress: () => false,
            progressFraction: () => 0,
            isWatchLater: () => false,
          },
        },
        { provide: WebAnalyticsService, useValue: { trackFeatureAction: tracks } },
        { provide: SermonRagService, useValue: { searchMoments: search, recordResultClick } },
        { provide: AiSearchLauncherService, useValue: { launchMomentsSummary: launch } },
      ],
    });
  });

  function setup() {
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.query.set('grace');
    component.draftQuery.set('grace');
    component.searchMode.set('MOMENTS');
    return { fixture, component };
  }

  it('keeps idle, loading, moments error, and empty states distinct with exact copy', async () => {
    const { fixture, component } = setup();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Recent searches');
    expect(root.querySelector('ca-empty-state')).toBeNull();

    search.mockRejectedValueOnce(new Error('Connection lost'));
    const pending = component.loadMore(true);
    fixture.detectChanges();
    expect(root.querySelector('.centered-spinner .spinner')).not.toBeNull();
    await pending;
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Could not search sermon moments.');

    search.mockResolvedValueOnce([]);
    root.querySelector<HTMLButtonElement>('ca-error-state button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(search).toHaveBeenCalledTimes(2);
    expect(root.querySelector('[role=alert]')).toBeNull();
    expect(root.querySelector('ca-empty-state [role=status]')?.textContent)
      .toContain('No results for "grace"');
    expect(root.querySelector('ca-empty-state [role=status]')?.textContent)
      .not.toContain('No results for "grace".');
  });

  it('prompts to sign in instead of showing a connection error when moments search returns 401', async () => {
    const { fixture, component } = setup();
    const root = fixture.nativeElement as HTMLElement;

    search.mockRejectedValueOnce(new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' }));
    await component.loadMore(true);
    fixture.detectChanges();

    expect(root.querySelector('ca-error-state')).toBeNull();
    expect(root.textContent).toContain('Sign in to search sermon moments');
    expect(root.querySelector('app-google-sign-in-button')).not.toBeNull();
  });

  it('renders Search Videos heading, single Moments toggle chip, inline submit icon, and always docked bar', async () => {
    const fixture = TestBed.createComponent(SearchComponent);
    const component = fixture.componentInstance;
    const submit = vi.spyOn(component, 'submitSearch').mockImplementation(() => {});
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.heading-title')?.textContent?.trim()).toBe('Search Videos');
    expect(root.querySelector('app-search-layout.is-docked')).not.toBeNull();

    const input = root.querySelector<HTMLInputElement>('input[aria-label="Search Videos"]')!;
    expect(input.getAttribute('placeholder')).toBe('Search videos or moments');
    input.value = 'pe';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(component.draftQuery()).toBe('pe');
    expect(component.query()).toBe('');
    expect(submit).not.toHaveBeenCalled();

    // Only the single Moments toggle chip exists, no sort dropdown.
    const chips = [...root.querySelectorAll<HTMLButtonElement>('.moments-toggle-chip')];
    expect(chips).toHaveLength(1);
    expect(chips[0].textContent?.trim()).toBe('Moments');
    expect(root.querySelector('select')).toBeNull();

    // Scoped recents use startsWith filtering and pass [typing]
    expect(component.recentQueries()).toEqual(['peace']);
    expect(root.querySelector('.recent-pick strong')?.textContent).toBe('pe');

    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(submit).toHaveBeenCalledOnce();
  });

  it('keeps scoped history separate between video and moments and focuses input on fill', async () => {
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;

    expect(component.historyScope()).toBe('video');
    expect(component.recentQueries()).toEqual(['peace', 'hope']);

    root.querySelector<HTMLButtonElement>('.recent-fill')!.click();
    expect(component.draftQuery()).toBe('peace');

    // Toggle to Moments scope — separate history
    component.draftQuery.set('');
    component.toggleMomentsMode();
    fixture.detectChanges();
    expect(component.historyScope()).toBe('moments');
    expect(component.recentQueries()).toEqual([]);

    component.submitSearch('forgiveness');
    expect(component.recentQueries()).toEqual(['forgiveness']);
    expect(saved).not.toHaveBeenCalled();
  });

  it('renders moments summary header, full-width Ask AI banner, compact card without tier badge, and records click', async () => {
    const { fixture, component } = setup();
    await component.loadMore(true);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('.moments-summary')?.textContent?.trim()).toBe('1 moment for “grace”');
    expect(root.querySelector('.moment-badge')).toBeNull();
    expect(root.querySelector('.moment-thumb-time')).toBeNull();
    expect(root.querySelector('.moment-sub')?.textContent?.trim()).toBe('Speaker · 0:15');
    expect(root.querySelector('.moment-quote-inline')?.textContent?.trim()).toBe('“Grace”');

    const askBtn = root.querySelector<HTMLButtonElement>('.ask-ai-banner')!;
    expect(askBtn).not.toBeNull();
    expect(askBtn.textContent).toContain('Ask AI about these moments');
    askBtn.click();
    expect(launch).toHaveBeenCalledWith({
      userQuery: 'grace',
      matchedExcerptsOnly: true,
      moments: [{ videoId: moment.videoId, startSeconds: 15 }],
    });

    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    root.querySelector<HTMLAnchorElement>('.moment-main')!.click();
    expect(recordResultClick).toHaveBeenCalledWith({
      rank: 0,
      score: moment.score,
      videoId: moment.videoId,
    });
  });

  it('handles ?filter=shorts with Search Shorts heading, hidden Moments chip, no extra section heading, and id query param', async () => {
    const shorts = [
      { id: 's-1', title: 'Short Clip', channelTitle: 'Church', viewCount: 5, duration: '0:42', thumbnailUrl: '' } as Video,
    ];
    searchVideos.mockResolvedValueOnce(shorts);
    params.next(convertToParamMap({ filter: 'shorts', q: 'faith' }));
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    await vi.waitFor(() => expect(component.loading()).toBe(false));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(component.shortsOnlyMode()).toBe(true);
    expect(root.querySelector('.heading-title')?.textContent?.trim()).toBe('Search Shorts');
    expect(root.querySelector('input')?.getAttribute('placeholder')).toBe('Search shorts');
    expect(root.querySelector('.moments-toggle-chip')).toBeNull();
    expect(root.querySelector('.section-title')).toBeNull();
    expect(root.querySelector('.shorts-grid .short-card')?.getAttribute('href')).toContain('/shorts?id=s-1');
    expect(root.querySelector('.short-thumb-fallback')?.textContent).toContain('broken_image');
    expect(search).not.toHaveBeenCalled();
  });

  it('shows Shorts shelf See all only when more than 3 shorts and dims shorts during selection mode', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const videos = [{ id: 'v-1', title: 'Full Sermon', channelTitle: 'Church', viewCount: 10, thumbnailUrl: '' } as Video];
    const fourShorts = [1, 2, 3, 4].map((i) => ({
      id: `s-${i}`, title: `Quick ${i}`, channelTitle: 'Church', viewCount: 5, thumbnailUrl: '',
    } as Video));
    searchVideos.mockResolvedValueOnce(videos).mockResolvedValueOnce(fourShorts);
    params.next(convertToParamMap({ q: 'grace' }));
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    await vi.waitFor(() => expect(component.visibleShorts()).toHaveLength(4));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('.see-all-btn')).not.toBeNull();

    component.enterSelectionMode();
    fixture.detectChanges();
    expect(root.querySelector('.see-all-btn')).toBeNull();
    expect(root.querySelector('.shorts-shelf .short-card')?.classList.contains('dimmed')).toBe(true);
    expect(root.querySelector('.shorts-shelf .short-card')?.getAttribute('aria-disabled')).toBe('true');
  });
});
