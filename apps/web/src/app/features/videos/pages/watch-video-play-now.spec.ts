import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { vi } from 'vitest';
import { ChannelService } from '../../channels/services/channel.service';
import { Video } from '../models/video.model';
import { VideoService } from '../services/video.service';
import { WatchVideoComponent } from './watch-video.component';

const current = {
  id: 'current',
  title: 'Current',
  duration: '00:30',
  streamUrl: 'data:video/mp4;base64,',
} as Video;
const next = { ...current, id: 'next', title: 'Next' };

describe('WatchVideoComponent Play Now', () => {
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let component: WatchVideoComponent;
  let videoService: VideoService;

  beforeEach(() => {
    localStorage.clear();
    params = new BehaviorSubject(convertToParamMap({ id: current.id }));
    TestBed.configureTestingModule({
      imports: [WatchVideoComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: params, queryParamMap: of(convertToParamMap({})) },
        },
      ],
    });
    vi.spyOn(TestBed.inject(ChannelService), 'loadSubscriptions').mockResolvedValue();
    videoService = TestBed.inject(VideoService);
    component = TestBed.createComponent(WatchVideoComponent).componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    localStorage.clear();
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
});

