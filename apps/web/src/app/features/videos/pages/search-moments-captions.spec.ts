import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { BibleService } from '../../bible/services/bible.service';
import { ChannelService } from '../../channels/services/channel.service';
import { SermonMoment, SermonRagService } from '../services/sermon-rag.service';
import { VideoService } from '../services/video.service';
import { Video } from '../models/video.model';
import { VideoLibraryService } from '../services/video-library.service';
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

describe('Moments Ask AI', () => {
  const search = vi.fn<(query: string) => Promise<SermonMoment[]>>();
  const launch = vi.fn();
  const searchVideos = vi.fn<VideoService['searchVideos']>();
  const tracks = vi.fn();
  const saved = vi.fn();
  const cleared = vi.fn();
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(() => {
    search.mockReset().mockResolvedValue([moment]);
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
        { provide: BibleService, useValue: { books: () => [1] } },
        { provide: VideoLibraryService, useValue: {
          recentSearches: () => ['peace'],
          addRecentSearch: saved,
          removeRecentSearch: vi.fn(),
          clearRecentSearches: cleared,
          queue: () => [],
          autoplay: () => false,
          isWatched: () => false,
          isInProgress: () => false,
          progressFraction: () => 0,
          isWatchLater: () => false,
          isFavourite: () => false,
        } },
        { provide: WebAnalyticsService, useValue: { trackFeatureAction: tracks } },
        { provide: ChannelService, useValue: {
          rankedChannels: () => [], subscribedIds: () => [],
          fetchChannels: vi.fn(), loadSubscriptions: vi.fn(),
        } },
        { provide: SermonRagService, useValue: { searchMoments: search } },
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
    component.typeFilter.set('MOMENTS');
    return { fixture, component };
  }

  it('keeps idle, active, failed, and submitted-empty searches distinct', async () => {
    const { fixture, component } = setup();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Recent searches');
    expect(root.textContent).not.toContain('Type to search');
    expect(root.querySelector('ca-empty-state')).toBeNull();

    search.mockRejectedValueOnce(new Error('Connection lost'));
    const pending = component.loadMore(true);
    fixture.detectChanges();
    expect(root.querySelector('[role=status]')?.textContent).toContain('Searching');
    await pending;
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Search failed');

    search.mockResolvedValueOnce([]);
    root.querySelector<HTMLButtonElement>('ca-error-state button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(search).toHaveBeenCalledTimes(2);
    expect(root.querySelector('[role=alert]')).toBeNull();
    expect(root.querySelector('ca-empty-state [role=status]')?.textContent)
      .toContain('No results for "grace".');
  });

  it('submits the shared field explicitly and keeps sorting a native select', async () => {
    const fixture = TestBed.createComponent(SearchComponent);
    const component = fixture.componentInstance;
    const submit = vi.spyOn(component, 'submitSearch').mockImplementation(() => {});
    const sort = vi.spyOn(component, 'selectSort').mockImplementation(() => {});
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('input[aria-label="Search videos, shorts and moments"]')!;
    input.value = 'grace';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(component.draftQuery()).toBe('grace');
    expect(component.query()).toBe('');
    expect(submit).not.toHaveBeenCalled();

    expect(root.querySelector('form app-search-input button[type="submit"]')).not.toBeNull();
    expect(root.querySelector('form .search-ico')).toBeNull();
    expect(root.querySelectorAll('.filter-chips button')).toHaveLength(5);
    expect(root.querySelector('select')).toBeNull();
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(submit).toHaveBeenCalledOnce();

    component.filtersVisible.set(true);
    fixture.detectChanges();
    const select = root.querySelector<HTMLSelectElement>('select[aria-label="Sort search results"]')!;
    select.value = 'latest';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(sort).toHaveBeenCalledWith('latest');
  });

  it('opens a prefilled Moments URL docked and uses the same field for history and reset', async () => {
    params.next(convertToParamMap({ q: 'grace', type: 'MOMENTS' }));
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const field = root.querySelector('input');
    expect(root.querySelector('app-search-layout.is-docked')).not.toBeNull();
    expect(search).toHaveBeenCalledWith('grace', 30);

    root.querySelector<HTMLButtonElement>('[aria-label="Clear search"]')!.click();
    fixture.detectChanges();
    expect(root.querySelector('app-search-layout.is-docked')).toBeNull();

    root.querySelector<HTMLButtonElement>('.recent-pick')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('input')).toBe(field);
    expect(root.querySelector('app-search-layout.is-docked')).not.toBeNull();
    expect(search).toHaveBeenLastCalledWith('peace', 30);
    expect(saved).toHaveBeenCalledWith('peace');
  });

  it('switches to Channels without accepting a late Moments response and resets an empty submission', async () => {
    let resolve!: (moments: SermonMoment[]) => void;
    search.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    params.next(convertToParamMap({ q: 'grace', type: 'MOMENTS' }));
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(component.loading()).toBe(true);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.filter-chips button')).toHaveLength(5);
    params.next(convertToParamMap({ q: 'grace', type: 'CHANNELS' }));
    resolve([moment]);
    await fixture.whenStable();
    expect(component.typeFilter()).toBe('CHANNELS');
    expect(component.momentResults()).toEqual([]);
    expect(component.loading()).toBe(false);

    component.submitSearch('  ');
    fixture.detectChanges();
    expect(component.query()).toBe('');
    expect(root.querySelector('app-search-layout.is-docked')).toBeNull();
  });

  it('allows idle filter selection without issuing a request or leaving matching recents', () => {
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;
    component.draftQuery.set('pea');
    root.querySelectorAll<HTMLButtonElement>('.filter-chips button')[1].click();
    fixture.detectChanges();
    expect(component.selectedTypes()).toEqual(['SHORT']);
    expect(root.querySelector('.recent-pick')?.textContent?.trim()).toBe('peace');
    expect(nav).not.toHaveBeenCalled();
    expect(searchVideos).not.toHaveBeenCalled();
    expect(search).not.toHaveBeenCalled();
  });

  it('pairs server media types and Moments independently, and retains moment context on pagination', async () => {
    const items = Array.from({ length: 24 }, (_, i) =>
      ({ id: 'video-' + i, title: 'Grace', channelTitle: 'Church', viewCount: 0 } as Video));
    const shorts = [
      { id: 'short-1', title: 'Grace Short', channelTitle: 'Church', viewCount: 120, thumbnailUrl: '' } as Video,
    ];
    searchVideos
      .mockResolvedValueOnce(items)
      .mockResolvedValueOnce(shorts)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(shorts);
    params.next(convertToParamMap({ q: 'grace' }));
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    await vi.waitFor(() => expect(component.resultCount()).toBe(26));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(searchVideos).toHaveBeenCalledWith('grace', expect.objectContaining({ type: 'VIDEO', limit: 24, offset: 0 }));
    expect(searchVideos).toHaveBeenCalledWith('grace', expect.objectContaining({ type: 'SHORT', limit: 8, offset: 0 }));
    expect(search).toHaveBeenCalledTimes(1);
    expect([...root.querySelectorAll('.filter-chips button')].map((button) => button.textContent?.trim()))
      .toEqual(['Videos', 'Shorts', 'Moments', 'Channels', 'Bible']);
    expect(root.querySelector('.shorts-shelf .short-card')?.getAttribute('href')).toContain('/shorts?shortId=short-1');
    expect(root.querySelector('.result-summary')?.textContent).toContain('26 results loaded');
    expect(root.querySelectorAll('.result-summary button')).toHaveLength(1);

    await component.loadMore(false);
    expect(searchVideos).toHaveBeenLastCalledWith('grace', expect.objectContaining({ type: 'VIDEO', limit: 24, offset: 24 }));
    expect(search).toHaveBeenCalledTimes(1);
    expect(component.momentPrompt()).toHaveLength(1);

    component.draftQuery.set('pea');
    component.toggleMediaType('SHORT');
    await vi.waitFor(() => expect(component.loading()).toBe(false));
    expect(searchVideos).toHaveBeenLastCalledWith('grace', expect.objectContaining({ type: 'SHORT', limit: 24, offset: 0 }));
    expect(component.visibleShorts().map((s) => s.id)).toEqual(['short-1']);
    expect(search).toHaveBeenCalledTimes(1);
    expect(component.momentPrompt()).toEqual([]);
    expect(component.query()).toBe('grace');
    expect(component.draftQuery()).toBe('pea');
    expect(component.recentQueries()).toEqual(['peace']);

    component.toggleMediaType('MOMENTS');
    await vi.waitFor(() => expect(component.resultCount()).toBe(1));
    expect(searchVideos).toHaveBeenLastCalledWith('grace', expect.objectContaining({ type: 'SHORT', limit: 24, offset: 0 }));
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('handles ?filter=shorts by defaulting to Shorts-only mode, updating placeholder, and hiding Moments chip', async () => {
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
    expect(component.typeFilter()).toBe('SHORT');
    expect(root.querySelector('input')?.getAttribute('placeholder')).toBe('Search shorts');
    expect([...root.querySelectorAll('.filter-chips button')].map((b) => b.textContent?.trim()))
      .toEqual(['Videos', 'Shorts', 'Channels', 'Bible']);
    expect(root.querySelector('.shorts-grid .short-card')?.getAttribute('href')).toContain('/shorts?shortId=s-1');
    expect(root.querySelector('.short-dur-badge')?.textContent?.trim()).toBe('0:42');
    expect(root.querySelector('.short-overlay .short-title')?.textContent?.trim()).toBe('Short Clip');
    expect(root.querySelector('.short-overlay .short-stats')?.textContent?.trim()).toContain('5');
    expect(search).not.toHaveBeenCalled();
  });

  it('wires empty-state recovery buttons, Channels/Bible chips, and recents Clear all & Fill controls', async () => {
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    search.mockResolvedValue([]);
    searchVideos.mockResolvedValue([]);
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;

    // Recents controls: Clear all + Fill + prefix bolding
    component.draftQuery.set('pe');
    fixture.detectChanges();
    expect(root.querySelector('.recent-pick strong')?.textContent).toBe('pe');
    root.querySelector<HTMLButtonElement>('.recent-fill')!.click();
    expect(component.draftQuery()).toBe('peace');
    root.querySelector<HTMLButtonElement>('.recent-clear-all')!.click();
    expect(cleared).toHaveBeenCalledOnce();

    // Channels / Bible chips
    const chipButtons = [...root.querySelectorAll<HTMLButtonElement>('.filter-chips button')];
    chipButtons.find((b) => b.textContent?.trim() === 'Channels')!.click();
    expect(component.typeFilter()).toBe('CHANNELS');
    chipButtons.find((b) => b.textContent?.trim() === 'Bible')!.click();
    expect(component.typeFilter()).toBe('BIBLE');

    // Zero-results recovery buttons
    component.typeFilter.set('SHORT');
    component.query.set('nohits');
    component.draftQuery.set('nohits');
    await component.loadMore(true);
    fixture.detectChanges();
    const emptyButtons = [...root.querySelectorAll<HTMLButtonElement>('.empty-actions button')];
    expect(emptyButtons.map((b) => b.textContent?.trim())).toEqual(['Try All', 'Clear search']);
    emptyButtons[0].click();
    expect(component.typeFilter()).toBe('ALL');
    emptyButtons[1].click();
    expect(component.query()).toBe('');
    expect(nav).toHaveBeenCalled();
  });

  it('switches from Shorts shelf See all button to Shorts-only grid', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const videos = [{ id: 'v-1', title: 'Full Sermon', channelTitle: 'Church', viewCount: 10, thumbnailUrl: '' } as Video];
    const shorts = [{ id: 's-1', title: 'Quick Word', channelTitle: 'Church', viewCount: 5, thumbnailUrl: '' } as Video];
    searchVideos
      .mockResolvedValueOnce(videos)
      .mockResolvedValueOnce(shorts)
      .mockResolvedValueOnce(shorts);
    params.next(convertToParamMap({ q: 'grace' }));
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    await vi.waitFor(() => expect(component.visibleShorts()).toHaveLength(1));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    const seeAll = root.querySelector<HTMLButtonElement>('.see-all-btn')!;
    expect(seeAll).not.toBeNull();
    seeAll.click();
    await vi.waitFor(() => expect(component.loading()).toBe(false));
    fixture.detectChanges();
    expect(component.typeFilter()).toBe('SHORT');
    expect(root.querySelector('.shorts-grid')).not.toBeNull();
  });

  it('keeps matching Moments available if the video source fails', async () => {
    searchVideos.mockRejectedValueOnce(new Error('Video connection lost'));
    params.next(convertToParamMap({ q: 'grace' }));
    const fixture = TestBed.createComponent(SearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    await vi.waitFor(() => expect(component.loading()).toBe(false));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(component.resultCount()).toBe(1);
    expect(component.hasMore()).toBe(false);
    expect(component.momentPrompt()).toHaveLength(1);
    expect(root.querySelector('ca-error-state [role="alert"]')?.textContent).toContain('Some results could not load');
    expect(root.querySelector('.moment-card')).not.toBeNull();
  });

  it('offers Ask AI as soon as moments load, without a caption lookup', async () => {
    const { fixture, component } = setup();
    await component.loadMore(true);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.moment-card')).not.toBeNull();
    expect(root.textContent).not.toContain('Checking captions');
    root.querySelector<HTMLButtonElement>('.section-head button')!.click();
    expect(launch).toHaveBeenCalledWith({
      userQuery: 'grace', moments: [{ videoId: moment.videoId, startSeconds: 15 }],
    });
  });

  it('does not send an earlier query’s moments or launch without sources', async () => {
    const { component } = setup();
    await component.loadMore(true);
    component.query.set('hope');
    component.askAiMoments();
    expect(launch).not.toHaveBeenCalled();

    search.mockResolvedValueOnce([]);
    await component.loadMore(true);
    component.askAiMoments();
    expect(launch).not.toHaveBeenCalled();

    search.mockResolvedValueOnce([{ ...moment, videoId: 'bbbbbbbbbbb' }]);
    await component.loadMore(true);
    component.askAiMoments();
    expect(launch).toHaveBeenCalledWith({
      userQuery: 'hope', moments: [{ videoId: 'bbbbbbbbbbb', startSeconds: 15 }],
    });
    component.typeFilter.set('VIDEO');
    expect(component.momentPrompt()).toEqual([]);
  });

  it('renders moment thumbnail with timestamp and shares moment link via clipboard fallback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const origShare = navigator.share;
    Object.defineProperty(navigator, 'share', {
      value: undefined,
      configurable: true,
    });

    try {
      const { fixture, component } = setup();
      await component.loadMore(true);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      const thumb = root.querySelector<HTMLImageElement>('.moment-thumb');
      expect(thumb?.getAttribute('src')).toBe(
        `https://img.youtube.com/vi/${moment.videoId}/hqdefault.jpg`,
      );
      expect(root.querySelector('.moment-thumb-time')?.textContent?.trim()).toBe('0:15');

      const shareBtn = root.querySelector<HTMLButtonElement>('.moment-share-btn')!;
      expect(shareBtn).not.toBeNull();
      shareBtn.click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledOnce());
      expect(writeText.mock.calls[0][0]).toContain(`/watch/${moment.videoId}?t=15&q=grace`);

      component.onMomentThumbError(moment.videoId);
      fixture.detectChanges();
      expect(root.querySelector('.moment-thumb')).toBeNull();
      expect(root.querySelector('.moment-thumb-fallback')).not.toBeNull();
    } finally {
      Object.defineProperty(navigator, 'share', {
        value: origShare,
        configurable: true,
      });
    }
  });
});
