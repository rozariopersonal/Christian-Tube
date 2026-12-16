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

describe('Moments Ask AI caption checks', () => {
  const lookup = vi.fn<(moments: SermonMoment[]) => Promise<SermonMoment[]>>();
  const search = vi.fn<(query: string) => Promise<SermonMoment[]>>();
  const launch = vi.fn();
  const tracks = vi.fn();

  beforeEach(() => {
    lookup.mockReset();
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
          channels: () => [], subscribedIds: () => [],
          fetchChannels: vi.fn(), loadSubscriptions: vi.fn(),
        } },
        { provide: SermonRagService, useValue: { searchMoments: search, captionedMoments: lookup } },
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

  it('prefetches without blocking cards and launches synchronously after confirmation', async () => {
    let finish!: (moments: SermonMoment[]) => void;
    lookup.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const { fixture, component } = setup();
    await component.loadMore(true);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.moment-card')).not.toBeNull();
    expect(root.textContent).toContain('Checking captions for Ask AI');
    component.askAiMoments();
    expect(launch).not.toHaveBeenCalled();
    const next = { ...moment, videoId: 'bbbbbbbbbbb', startSeconds: 90 };
    finish([next]);
    await Promise.resolve();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.section-head button')!.click();
    expect(launch).toHaveBeenCalledWith({
      userQuery: 'grace', moments: [{ videoId: next.videoId, startSeconds: 90 }],
    });
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('ignores earlier searches and shows empty and unavailable feedback', async () => {
    let finish!: (moments: SermonMoment[]) => void;
    lookup
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('offline'));
    const { fixture, component } = setup();
    await component.loadMore(true);

    component.query.set('faith');
    await component.loadMore(true);
    finish([moment]);
    await Promise.resolve();
    expect(component.momentPrompt()).toEqual({ query: 'faith', status: 'empty' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No captioned matches for Ask AI.');
    component.askAiMoments();
    expect(launch).not.toHaveBeenCalled();

    component.query.set('hope');
    await component.loadMore(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Could not check captions for Ask AI.');
    component.typeFilter.set('VIDEO');
    expect(component.momentPrompt()).toBeNull();
  });
});
