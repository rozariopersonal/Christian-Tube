import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { Video } from '../../videos/models/video.model';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import { VideoService } from '../../videos/services/video.service';
import { Channel, normalizeChannel } from '../models/channel.model';
import { ChannelService } from '../services/channel.service';
import { ChannelDetailComponent } from './channel-detail.component';

const makeVideo = (id: string, title: string, extra?: Partial<Video>): Video => ({
  id,
  title,
  description: 'A sermon description',
  thumbnailUrl: `https://example.com/${id}.jpg`,
  channelId: 'ch-1',
  channelTitle: 'Grace Church',
  publishedAt: '2026-01-01T00:00:00Z',
  duration: '10:00',
  viewCount: 1200,
  isLive: false,
  ...extra,
});

describe('ChannelDetailComponent', () => {
  const sampleChannel: Channel = normalizeChannel({
    id: 'ch-1',
    title: 'Grace Church',
    description: 'Teaching the Word faithfully.',
    subscriberCount: 2500,
    videoCount: 42,
    isActive: true,
  });

  const sampleVideos = [makeVideo('v1', 'Sunday Message')];
  const sampleShorts = [
    makeVideo('s1', 'Grace Short', { type: 'SHORT', duration: '0:45', viewCount: 300 }),
  ];

  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let subscribedIdsSig: ReturnType<typeof signal<string[]>>;
  let fetchChannelDetails: ReturnType<typeof vi.fn>;
  let queryVideos: ReturnType<typeof vi.fn<VideoService['queryVideos']>>;

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ id: 'ch-1' }));
    subscribedIdsSig = signal<string[]>([]);
    fetchChannelDetails = vi.fn().mockResolvedValue(sampleChannel);
    queryVideos = vi.fn<VideoService['queryVideos']>().mockImplementation(async (opts) => {
      if (opts?.type === 'SHORT') return sampleShorts;
      return sampleVideos;
    });

    TestBed.configureTestingModule({
      imports: [ChannelDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        {
          provide: ChannelService,
          useValue: {
            subscribedIds: subscribedIdsSig,
            fetchChannelDetails,
            loadSubscriptions: vi.fn().mockResolvedValue(undefined),
            toggleSubscribe: vi.fn((id: string) => {
              const cur = new Set(subscribedIdsSig());
              if (cur.has(id)) cur.delete(id);
              else cur.add(id);
              subscribedIdsSig.set([...cur]);
            }),
          },
        },
        { provide: VideoService, useValue: { queryVideos } },
        {
          provide: VideoLibraryService,
          useValue: {
            queue: () => [],
            autoplay: () => false,
            isWatched: () => false,
            watchStatus: () => 'unwatched',
            isInProgress: () => false,
            progressFraction: () => 0,
            isWatchLater: () => false,
            isFavourite: () => false,
          },
        },
      ],
    });
  });

  async function renderLoaded() {
    const fixture = TestBed.createComponent(ChannelDetailComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      root: fixture.nativeElement as HTMLElement,
    };
  }

  it('renders ca-skeleton while loading and ca-error-state on failure', async () => {
    fetchChannelDetails.mockReturnValueOnce(new Promise(() => {}));
    const loadingFixture = TestBed.createComponent(ChannelDetailComponent);
    loadingFixture.detectChanges();
    expect(loadingFixture.nativeElement.querySelector('.channel-skeleton ca-skeleton')).not.toBeNull();

    fetchChannelDetails.mockRejectedValueOnce(new Error('Network down'));
    const errFixture = TestBed.createComponent(ChannelDetailComponent);
    errFixture.detectChanges();
    await vi.waitFor(() => expect(errFixture.componentInstance.loading()).toBe(false));
    errFixture.detectChanges();
    expect(errFixture.nativeElement.querySelector('ca-error-state')).not.toBeNull();
  });

  it('renders Follow button with add/check icon and routes home Shorts strip to /shorts?shortId=...', async () => {
    const { fixture, root } = await renderLoaded();

    const followHost = root.querySelector<HTMLElement>('ca-button.follow-btn')!;
    const followBtn = followHost.querySelector<HTMLButtonElement>('button')!;
    expect(followHost.classList.contains('active')).toBe(true);
    expect(followHost.querySelector('.btn-icon')?.textContent?.trim()).toBe('add');

    followBtn.click();
    fixture.detectChanges();
    expect(followHost.classList.contains('active')).toBe(false);
    expect(followHost.querySelector('.btn-icon')?.textContent?.trim()).toBe('check');

    const homeShortLink = root.querySelector<HTMLAnchorElement>('.shorts-strip .short-tile')!;
    expect(homeShortLink.getAttribute('href')).toContain('/shorts?shortId=s1');
  });

  it('renders 9:16 portrait Short cards on the Shorts tab instead of app-video-card', async () => {
    const { fixture, component, root } = await renderLoaded();

    component.selectTab('shorts');
    await vi.waitFor(() => expect(component.tabLoading()).toBe(false));
    fixture.detectChanges();

    expect(root.querySelector('app-video-card')).toBeNull();
    const shortTile = root.querySelector<HTMLAnchorElement>('.shorts-grid .short-tile')!;
    expect(shortTile).not.toBeNull();
    expect(shortTile.getAttribute('href')).toContain('/shorts?shortId=s1');
    expect(shortTile.querySelector('.short-dur-badge')?.textContent?.trim()).toBe('0:45');
    expect(shortTile.querySelector('.short-overlay .short-title')?.textContent?.trim()).toBe('Grace Short');
  });

  it('renders Description heading and Stats section on the About tab', async () => {
    const { fixture, component, root } = await renderLoaded();

    component.selectTab('about');
    fixture.detectChanges();

    const headings = [...root.querySelectorAll('.about-heading')].map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Description', 'Stats']);
    const aboutText = root.querySelector('.about-card')?.textContent ?? '';
    expect(aboutText).toContain('Teaching the Word faithfully.');
    expect(aboutText).toContain('2.5K followers');
    expect(aboutText).toContain('42 videos');
  });

  it('renders ca-empty-state when a tab has no items', async () => {
    queryVideos.mockImplementation(async (opts) => {
      if (opts?.type === 'SHORT') return [];
      return sampleVideos;
    });
    const { fixture, component, root } = await renderLoaded();

    component.selectTab('shorts');
    await vi.waitFor(() => expect(component.tabLoading()).toBe(false));
    fixture.detectChanges();

    expect(root.querySelector('ca-empty-state')?.textContent).toContain('No shorts found.');
  });

  it('switches video sort order via ca-chip sort selector on Videos tab', async () => {
    const { fixture, component, root } = await renderLoaded();
    component.selectTab('videos');
    await vi.waitFor(() => expect(component.tabLoading()).toBe(false));
    fixture.detectChanges();

    const sortBtns = root.querySelectorAll<HTMLButtonElement>('.sort-row ca-chip button.chip-main');
    expect(sortBtns.length).toBeGreaterThan(1);
    sortBtns[1].click();
    fixture.detectChanges();
    expect(component.sort()).not.toBe('latest');
  });
});
