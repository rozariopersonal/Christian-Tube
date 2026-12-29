import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { AudioTrack } from '../../audio/models/audio.model';
import { AudioLibraryService } from '../../audio/services/audio-library.service';
import { AudioPlayerService } from '../../audio/services/audio-player.service';
import { ChannelService } from '../../channels/services/channel.service';
import { Video } from '../models/video.model';
import { VideoService } from '../services/video.service';
import { WatchVideoComponent } from './watch-video.component';

const current = {
  id: 'current',
  title: 'Current',
  thumbnailUrl: '',
  channelId: '',
  channelTitle: 'Church',
  viewCount: 0,
  publishedAt: '',
  isLive: false,
  duration: '00:30',
  streamUrl: 'data:video/mp4;base64,',
} satisfies Video;
const next = { ...current, id: 'next', title: 'Next' };

describe('WatchVideoComponent Play Now', () => {
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let fixture: ComponentFixture<WatchVideoComponent>;
  let component: WatchVideoComponent;
  let videoService: VideoService;

  beforeEach(() => {
    localStorage.clear();
    params = new BehaviorSubject(convertToParamMap({ id: current.id }));
    query = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      imports: [WatchVideoComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: params, queryParamMap: query },
        },
      ],
    });
    vi.spyOn(TestBed.inject(ChannelService), 'loadSubscriptions').mockResolvedValue();
    videoService = TestBed.inject(VideoService);
    fixture = TestBed.createComponent(WatchVideoComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('resumes a watched replay, honors explicit zero, and avoids writing on route load', async () => {
    vi.spyOn(videoService, 'fetchVideoById').mockResolvedValue(current);
    component.library.markWatched(current, 30);
    component.library.recordProgress(current, 11, 30);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    Object.defineProperty(el, 'duration', { value: 30, configurable: true });
    Object.defineProperty(el, 'readyState', { value: 1, configurable: true });
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(el.currentTime).toBe(11);

    const record = vi.spyOn(component.library, 'recordProgress');
    query.next(convertToParamMap({ t: '0' }));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.currentTime).toBe(0);
    // Saving the old mounted session is allowed. The new route itself must
    // not store its requested seek time as watched playback.
    expect(record.mock.calls.every(([, position]) => position === 11)).toBe(true);
    expect(component.library.resumeSeconds(current.id)).toBe(11);
    expect(component.library.isWatched(current.id)).toBe(true);

    el.currentTime = 5;
    el.dispatchEvent(new Event('timeupdate'));
    expect(component.library.resumeSeconds(current.id)).toBe(5);
    expect(component.library.isWatched(current.id)).toBe(true);
    expect(component.library.isInProgress(current.id)).toBe(true);
  });

  it('cancels the current countdown when autoplay is disabled', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const timer = vi.spyOn(globalThis, 'setInterval')
      .mockReturnValue(0 as unknown as ReturnType<typeof setInterval>);
    component.video.set(current);
    component.setAutoplay(true);
    component.library.addToQueue(next);
    component.onPlaybackEnded();
    expect(component.countdown()).toBe(5);

    component.setAutoplay(false);

    expect(component.countdown()).toBeNull();
    const tick = timer.mock.calls.find((call) => call[1] === 1000)![0] as () => void;
    tick();
    expect(navigate).not.toHaveBeenCalled();
    expect(component.library.queue()).toEqual([next]);
  });

  it('keeps the next item queued if navigation is declined', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(false);
    component.video.set(current);
    component.library.addToQueue(next);

    await component.playNextNow();
    await component.playNextNow();

    expect(navigate).toHaveBeenCalledTimes(2);
    expect(component.library.queue()).toEqual([next]);
  });

  it('keeps an item when its video fails to load and consumes it after a successful retry', async () => {
    let finishLoad!: (video: Video | null) => void;
    const load = vi.spyOn(videoService, 'fetchVideoById').mockImplementation((id) =>
      id === current.id ? Promise.resolve(current) : new Promise((resolve) => {
        finishLoad = resolve;
      }),
    );
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(async () => {
      params.next(convertToParamMap({ id: next.id }));
      return true;
    });
    component.ngOnInit();
    await Promise.resolve();
    component.library.addToQueue(next);

    await component.playNextNow();
    await component.playNextNow();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(component.library.queue()).toEqual([next]);

    finishLoad(null);
    await Promise.resolve();
    expect(component.video()).toBeNull();
    expect(component.library.queue()).toEqual([next]);

    params.next(convertToParamMap({ id: current.id }));
    await Promise.resolve();
    await component.playNextNow();
    expect(load).toHaveBeenLastCalledWith(next.id);
    expect(component.library.queue()).toEqual([next]);

    finishLoad(next);
    await Promise.resolve();
    expect(component.video()).toEqual(next);
    expect(component.library.queue()).toEqual([]);
  });
  it('renders one accented Ask AI button and routes the button click', () => {
    const video = { ...current, channelTitle: 'Example channel', description: '' };
    vi.spyOn(videoService, 'fetchVideoById').mockResolvedValue(video);
    const ask = vi.spyOn(TestBed.inject(AiSearchLauncherService), 'launchVideoSummary');
    component.video.set(video);
    component.loading.set(false);
    fixture.detectChanges();

    const buttons = (fixture.nativeElement as HTMLElement)
      .querySelectorAll<HTMLButtonElement>('.bar-actions button');
    expect(buttons[0].textContent).toContain('Ask AI');
    expect(buttons[0].classList.contains('variant-filled')).toBe(true);
    const labels = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.bar-actions .btn-label')]
      .map((el) => el.textContent?.trim() ?? '');
    expect(labels.filter((label) => label === 'Ask AI')).toHaveLength(1);
    expect(labels).not.toContain('Read');
    buttons[0].click();
    expect(ask).toHaveBeenCalledWith({ videoId: video.id, title: video.title });
  });

  it('launches Ask AI for videos with false, missing, or confirmed caption metadata', async () => {
    const first = { ...current, id: 'aaaaaaaaaaa', hasCaptions: false };
    const second = { ...next, id: 'bbbbbbbbbbb' };
    const third = { ...current, id: 'ccccccccccc', hasCaptions: true };
    params.next(convertToParamMap({ id: first.id }));
    vi.spyOn(videoService, 'fetchVideoById').mockImplementation(async (id) =>
      [first, second, third].find((video) => video.id === id) ?? null);
    const launch = vi.spyOn(TestBed.inject(AiSearchLauncherService), 'launchVideoSummary');
    component.askAi();
    expect(launch).not.toHaveBeenCalled();

    component.ngOnInit();
    await Promise.resolve();
    component.askAi();
    expect(launch).toHaveBeenLastCalledWith({ videoId: first.id, title: first.title });

    params.next(convertToParamMap({ id: second.id }));
    await Promise.resolve();
    component.askAi();
    expect(launch).toHaveBeenLastCalledWith({ videoId: second.id, title: second.title });

    params.next(convertToParamMap({ id: third.id }));
    await Promise.resolve();
    component.askAi();
    expect(launch).toHaveBeenLastCalledWith({ videoId: third.id, title: third.title });
    expect(launch).toHaveBeenCalledTimes(3);
  });

  it('renders MomentBannerComponent for active moment context and handles replay, step, and dismiss', async () => {
    const first = {
      id: 'm1',
      videoId: current.id,
      title: current.title,
      speaker: 'Church',
      startSeconds: 10,
      endSeconds: 20,
      score: 0.032,
      text: 'Walk by faith.',
      tier: 'best' as const,
    };
    const second = { ...first, id: 'm2', startSeconds: 25, text: 'Not by sight.' };
    history.replaceState(
      { momentContext: { query: 'faith', moments: [first, second], index: 0 } },
      '',
    );
    vi.spyOn(videoService, 'fetchVideoById').mockResolvedValue(current);
    const seek = vi.spyOn(component, 'seekTo').mockImplementation(() => {});

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-moment-banner')).not.toBeNull();
    expect(root.querySelector('.moment-quote')?.textContent).toContain('Walk by faith.');

    component.onMomentReplay();
    expect(seek).toHaveBeenLastCalledWith(10);

    component.onMomentNext();
    fixture.detectChanges();
    expect(seek).toHaveBeenLastCalledWith(25);
    expect(root.querySelector('.moment-quote')?.textContent).toContain('Not by sight.');

    component.onMomentDismiss();
    fixture.detectChanges();
    expect(root.querySelector('app-moment-banner')).toBeNull();
    history.replaceState({}, '');
  });

  it('renders MomentListSectionComponent, updates Share label, and handles copy/share/saveNote actions', async () => {
    const first = {
      id: 'm1',
      videoId: current.id,
      title: 'Walk by faith',
      speaker: 'Church',
      startSeconds: 95,
      endSeconds: 120,
      score: 0.032,
      text: 'Walk by faith.',
      tier: 'best' as const,
    };
    const second = {
      ...first,
      id: 'm2',
      title: 'Not by sight',
      startSeconds: 140,
      text: 'Not by sight.',
    };
    history.replaceState(
      { momentContext: { query: 'faith', moments: [first, second], index: 0 } },
      '',
    );
    vi.spyOn(videoService, 'fetchVideoById').mockResolvedValue(current);
    const seek = vi.spyOn(component, 'seekTo').mockImplementation(() => {});
    const toast = TestBed.inject(CaToastService);
    const toastSpy = vi.spyOn(toast, 'show');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-moment-list-section')).not.toBeNull();
    expect(component.shareButtonLabel()).toBe('Share at 1:35');

    const rows = root.querySelectorAll<HTMLButtonElement>('.moment-row');
    expect(rows).toHaveLength(2);
    rows[1].click();
    fixture.detectChanges();
    expect(seek).toHaveBeenLastCalledWith(140);
    expect(component.shareButtonLabel()).toBe('Share at 2:20');

    await component.onMomentCopyLink(second);
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/watch/${current.id}?t=140`,
    );
    expect(toastSpy).toHaveBeenCalledWith('Link copied at 2:20', 'success');

    component.onMomentShare(second);
    expect(component.shareOpen()).toBe(true);
    expect(component.shareAtCurrent()).toBe(true);
    expect(component.currentSecondsSnapshot()).toBe(140);

    component.onMomentSaveNote(second);
    expect(component.noteOpen()).toBe(true);
    expect(component.momentNoteDraft()).toBe('[2:20] “Not by sight.”');

    history.replaceState({}, '');
  });

  it('shows Listen button for matched audio track and hands off position, metadata, and toast', async () => {
    const matchedTrack: AudioTrack = {
      id: 'track-99',
      seriesId: 'series-1',
      seriesTitle: 'Sermons',
      title: 'Current Audio',
      speaker: 'Church',
      durationSeconds: 1800,
      audioUrl: 'https://example.com/audio.mp3',
      youtubeVideoId: current.id,
    };
    const videoWithThumb: Video = {
      ...current,
      thumbnailUrl: 'https://example.com/thumb.jpg',
    };
    vi.spyOn(videoService, 'fetchVideoById').mockResolvedValue(videoWithThumb);
    vi.spyOn(TestBed.inject(AudioLibraryService), 'findTrackByYoutubeId').mockResolvedValue(
      matchedTrack,
    );
    const audioPlayer = TestBed.inject(AudioPlayerService);
    const handoffSpy = vi.spyOn(audioPlayer, 'handoffFromVideo').mockReturnValue(matchedTrack);
    const toastSpy = vi.spyOn(TestBed.inject(CaToastService), 'show');

    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    const listenBtn = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '.listen-audio-btn button',
    );
    expect(listenBtn).not.toBeNull();
    expect(listenBtn!.textContent).toContain('Listen');

    const el = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    Object.defineProperty(el, 'currentTime', { value: 75, writable: true, configurable: true });
    const pauseSpy = vi.spyOn(el, 'pause').mockImplementation(() => {});

    listenBtn!.click();
    expect(pauseSpy).toHaveBeenCalledOnce();
    expect(handoffSpy).toHaveBeenCalledWith(
      {
        id: videoWithThumb.id,
        title: videoWithThumb.title,
        thumbnailUrl: videoWithThumb.thumbnailUrl,
        channelTitle: videoWithThumb.channelTitle,
      },
      matchedTrack,
      75,
    );
    expect(toastSpy).toHaveBeenCalledWith('Switched to audio at 1:15', 'info');
  });

  it('renders ca-skeleton when loading and ca-empty-state when video is not found', () => {
    component.loading.set(true);
    component.video.set(null);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('ca-skeleton').length).toBeGreaterThan(0);

    component.loading.set(false);
    component.video.set(null);
    fixture.detectChanges();
    const empty = root.querySelector('ca-empty-state');
    expect(empty).not.toBeNull();
    expect(empty?.textContent).toContain('Video not found');
  });

  it('shows groupName subtitle, Follow icon, desc-meta separator, and Share modal a11y + Escape', () => {
    const rich: Video = {
      ...current,
      channelId: 'ch-1',
      channelTitle: 'Grace Church',
      groupName: 'Sermons',
      viewCount: 2500,
      publishedAt: '2026-01-01T00:00:00Z',
    };
    component.loading.set(false);
    component.video.set(rich);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.ch-subs')?.textContent).toContain('Sermons');
    const followBtn = root.querySelector<HTMLButtonElement>('.follow-btn button');
    expect(root.querySelector('ca-button.follow-btn')?.textContent).toContain('Follow');
    expect(followBtn?.querySelector('.btn-icon')?.textContent?.trim()).toBe('add');
    expect(root.querySelector('.desc-meta .meta-sep')?.textContent?.trim()).toBe('•');

    component.openShare();
    fixture.detectChanges();
    const dialog = root.querySelector('ca-modal-sheet.share-modal dialog[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.querySelector('input.share-input')?.getAttribute('aria-label')).toBe('Share link');
    component.onKeyDown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    fixture.detectChanges();
    expect(component.shareOpen()).toBe(false);
  });

  it('renders Up Next watched overlays and more_vert quick menu', () => {
    vi.spyOn(videoService, 'fetchVideoById').mockResolvedValue(current);
    fixture.detectChanges();
    component.loading.set(false);
    component.video.set(current);
    component.related.set([next]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.related-item-wrap app-video-watched-overlays').length).toBe(2);
    const moreBtn = root.querySelector<HTMLButtonElement>('.rel-more-btn');
    expect(moreBtn).not.toBeNull();
    moreBtn!.click();
    fixture.detectChanges();

    const menuItems = Array.from(root.querySelectorAll('.rel-menu [role="menuitem"]')).map((el) =>
      el.textContent?.trim(),
    );
    expect(menuItems.some((t) => t?.includes('Add to Queue'))).toBe(true);
    expect(menuItems.some((t) => t?.includes('Watch Later'))).toBe(true);
    expect(menuItems.some((t) => t?.includes('Save'))).toBe(true);
    expect(menuItems.some((t) => t?.includes('Share'))).toBe(true);
  });

  it('cycles playlist Loop mode and toggles Shuffle in playlist header', () => {
    vi.spyOn(videoService, 'fetchVideoById').mockResolvedValue(current);
    vi.spyOn(component.playlistService, 'playlistById').mockReturnValue({
      id: 'pl-1',
      title: 'Sunday Series',
      description: '',
      thumbnailUrl: '',
      videoCount: 2,
      videos: [current, next],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      clientUpdatedAt: 1,
    });
    query.next(convertToParamMap({ playlist: 'pl-1' }));
    fixture.detectChanges();
    component.loading.set(false);
    component.video.set(current);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.playlist-controls')).not.toBeNull();
    expect(component.playlistLoopMode()).toBe('off');
    component.cyclePlaylistLoop();
    expect(component.playlistLoopMode()).toBe('all');
    component.cyclePlaylistLoop();
    expect(component.playlistLoopMode()).toBe('one');
    component.cyclePlaylistLoop();
    expect(component.playlistLoopMode()).toBe('off');

    expect(component.playlistShuffle()).toBe(false);
    component.togglePlaylistShuffle();
    expect(component.playlistShuffle()).toBe(true);
  });

  it('toggles share timestamp checkbox, copies share URL, and handles autoplay countdown buttons', async () => {
    vi.spyOn(videoService, 'fetchVideoById').mockResolvedValue(current);
    fixture.detectChanges();
    component.loading.set(false);
    component.video.set(current);
    component.openShare();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const cb = root.querySelector<HTMLInputElement>('ca-modal-sheet.share-modal ca-checkbox input[type="checkbox"]')!;
    expect(cb).not.toBeNull();
    cb.checked = true;
    cb.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(component.shareAtCurrent()).toBe(true);

    const copyBtn = root.querySelector<HTMLButtonElement>('ca-modal-sheet.share-modal ca-button button')!;
    copyBtn.click();
    await Promise.resolve();

    component.related.set([next]);
    component.countdown.set(5);
    fixture.detectChanges();
    const apCancel = Array.from(root.querySelectorAll<HTMLButtonElement>('.ap-actions ca-button button'))[0];
    apCancel?.click();
    expect(component.countdown()).toBeNull();
  });
});
