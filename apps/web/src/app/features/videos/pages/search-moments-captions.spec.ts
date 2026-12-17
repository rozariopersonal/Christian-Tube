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

  beforeEach(() => {
    search.mockReset().mockResolvedValue([moment]);
    launch.mockReset();
    TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        { provide: VideoService, useValue: {} },
        { provide: BibleService, useValue: { books: () => [1] } },
        { provide: ScreenClassService, useValue: { isCompact: () => false } },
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
