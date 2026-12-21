import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Video } from '../models/video.model';
import { WatchQueueService } from '../services/watch-queue.service';
import { WatchQueuePanelComponent } from './watch-queue-panel.component';

const makeVideo = (id: string, title = `Video ${id}`): Video => ({
  id,
  title,
  thumbnailUrl: '',
  channelId: 'ch1',
  channelTitle: 'Grace Church',
  viewCount: 0,
  publishedAt: '',
  isLive: false,
  duration: '12:00',
});

describe('WatchQueuePanelComponent', () => {
  let fixture: ComponentFixture<WatchQueuePanelComponent>;
  let component: WatchQueuePanelComponent;
  let watchQueue: WatchQueueService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [WatchQueuePanelComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    watchQueue = TestBed.inject(WatchQueueService);
    watchQueue.clear();
    fixture = TestBed.createComponent(WatchQueuePanelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('hides when empty by default and shows empty state when showWhenEmpty is true', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.queue-box')).toBeNull();

    fixture.componentRef.setInput('showWhenEmpty', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.queue-empty')?.textContent).toContain(
      'Your watch queue is empty',
    );
  });

  it('renders queued items and supports reorder, play-next, remove, and clear', () => {
    const a = makeVideo('a', 'First Sermon');
    const b = makeVideo('b', 'Second Sermon');
    const c = makeVideo('c', 'Third Sermon');
    watchQueue.addToQueue(a);
    watchQueue.addToQueue(b);
    watchQueue.addToQueue(c);
    fixture.componentRef.setInput('currentVideoId', 'a');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.section-heading')?.textContent).toContain('Queue (3)');

    const rows = () => root.querySelectorAll('.queue-row');
    expect(rows()).toHaveLength(3);
    expect(rows()[0].classList.contains('now-playing')).toBe(true);

    // Move "Third Sermon" up
    const thirdMoveUp = rows()[2].querySelector<HTMLButtonElement>('button[aria-label="Move up"]')!;
    thirdMoveUp.click();
    fixture.detectChanges();
    expect(watchQueue.queue().map((v) => v.id)).toEqual(['a', 'c', 'b']);

    // Play next on "Second Sermon" (currently index 2)
    const playNextBtn = rows()[2].querySelector<HTMLButtonElement>('button[aria-label="Play next"]')!;
    playNextBtn.click();
    fixture.detectChanges();
    expect(watchQueue.queue().map((v) => v.id)).toEqual(['a', 'b', 'c']);

    // Remove "Second Sermon"
    const removeBtn = rows()[1].querySelector<HTMLButtonElement>('button[aria-label="Remove from queue"]')!;
    removeBtn.click();
    fixture.detectChanges();
    expect(watchQueue.queue().map((v) => v.id)).toEqual(['a', 'c']);

    // Clear queue
    root.querySelector<HTMLButtonElement>('.clear-q')!.click();
    fixture.detectChanges();
    expect(watchQueue.hasQueue()).toBe(false);
    expect(root.querySelector('.queue-box')).toBeNull();
  });

  it('emits playVideo and askAiForVideo for queued items', () => {
    const a = makeVideo('a', 'First Sermon');
    watchQueue.addToQueue(a);
    fixture.detectChanges();

    const playSpy = vi.fn();
    const askSpy = vi.fn();
    component.playVideo.subscribe(playSpy);
    component.askAiForVideo.subscribe(askSpy);

    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.q-main')!.click();
    expect(playSpy).toHaveBeenCalledWith(a);

    root.querySelector<HTMLButtonElement>('button[aria-label="Ask AI about this video"]')!.click();
    expect(askSpy).toHaveBeenCalledWith(a);
  });

  it('toggles autoplay when showAutoplay is enabled', () => {
    watchQueue.addToQueue(makeVideo('a'));
    watchQueue.setAutoplay(true);
    fixture.componentRef.setInput('showAutoplay', true);
    fixture.detectChanges();

    const toggle = fixture.nativeElement.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(toggle.checked).toBe(true);

    toggle.click();
    fixture.detectChanges();
    expect(watchQueue.autoplay()).toBe(false);
  });
});
