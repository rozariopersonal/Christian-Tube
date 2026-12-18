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
  const tracks = vi.fn();
  const saved = vi.fn();
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(() => {
    search.mockReset().mockResolvedValue([moment]);
    launch.mockReset();
    saved.mockReset();
    params = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params } },
        { provide: VideoService, useValue: {} },
        { provide: BibleService, useValue: { books: () => [1] } },
        { provide: VideoLibraryService, useValue: {
          recentSearches: () => ['peace'], addRecentSearch: saved, removeRecentSearch: vi.fn(),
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
    const input = root.querySelector<HTMLInputElement>('input[aria-label="Search videos, Bible and channels"]')!;
    input.value = 'grace';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(component.draftQuery()).toBe('grace');
    expect(component.query()).toBe('');
    expect(submit).not.toHaveBeenCalled();

    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(submit).toHaveBeenCalledOnce();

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

    root.querySelector<HTMLButtonElement>('.recent-search button')!.click();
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
    const button = [...root.querySelectorAll<HTMLButtonElement>('.filter-chips button')]
      .find((candidate) => candidate.textContent?.trim() === 'Channels')!;
    button.click();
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
});
