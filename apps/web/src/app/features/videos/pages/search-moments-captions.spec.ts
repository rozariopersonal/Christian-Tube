import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { BibleService } from '../../bible/services/bible.service';
import { ChannelService } from '../../channels/services/channel.service';
import { SermonMoment, SermonRagService } from '../services/sermon-rag.service';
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

describe('Moments Ask AI', () => {
  const search = vi.fn<(query: string) => Promise<SermonMoment[]>>();
  const launch = vi.fn();
  const tracks = vi.fn();
  const isCompact = vi.fn(() => false);

  beforeEach(() => {
    search.mockReset().mockResolvedValue([moment]);
    launch.mockReset();
    isCompact.mockReturnValue(false);
    TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        { provide: VideoService, useValue: {} },
        { provide: BibleService, useValue: { books: () => [1] } },
        { provide: ScreenClassService, useValue: { isCompact } },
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
    expect(root.textContent).toContain('Type to search');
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

  it('submits the compact search explicitly and keeps sorting a native select', async () => {
    isCompact.mockReturnValue(true);
    const fixture = TestBed.createComponent(SearchComponent);
    const component = fixture.componentInstance;
    const submit = vi.spyOn(component, 'submitCompactSearch').mockImplementation(() => {});
    const sort = vi.spyOn(component, 'selectSort').mockImplementation(() => {});
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('input[aria-label="Search videos, Bible and channels"]')!;
    input.value = 'grace';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(component.query()).toBe('grace');
    expect(submit).not.toHaveBeenCalled();

    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(submit).toHaveBeenCalledOnce();

    const select = root.querySelector<HTMLSelectElement>('select[aria-label="Sort search results"]')!;
    select.value = 'latest';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(sort).toHaveBeenCalledWith('latest');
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
