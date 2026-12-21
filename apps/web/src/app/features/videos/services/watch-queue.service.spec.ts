import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Video } from '../models/video.model';
import { VideoLibraryService } from './video-library.service';
import { WatchQueueService } from './watch-queue.service';

const makeVideo = (id: string, title = `Video ${id}`): Video => ({
  id,
  title,
  thumbnailUrl: '',
  channelId: 'ch1',
  channelTitle: 'Church',
  viewCount: 0,
  publishedAt: '',
  isLive: false,
  duration: '10:00',
});

describe('WatchQueueService', () => {
  let service: WatchQueueService;
  let library: VideoLibraryService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(WatchQueueService);
    library = TestBed.inject(VideoLibraryService);
    service.clear();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('adds unique videos to queue backed by VideoLibraryService', () => {
    const a = makeVideo('a');
    const b = makeVideo('b');

    expect(service.addToQueue(a)).toBe(true);
    expect(service.addToQueue(a)).toBe(false);
    expect(service.addToQueue(b)).toBe(true);

    expect(service.count()).toBe(2);
    expect(service.hasQueue()).toBe(true);
    expect(service.isInQueue('a')).toBe(true);
    expect(service.isInQueue('c')).toBe(false);
    expect(library.queue().map((v) => v.id)).toEqual(['a', 'b']);
  });

  it('playNext inserts immediately after the current video or moves existing item', () => {
    const a = makeVideo('a');
    const b = makeVideo('b');
    const c = makeVideo('c');
    const d = makeVideo('d');

    service.playNext(a);
    expect(service.queue().map((v) => v.id)).toEqual(['a']);

    service.addToQueue(b);
    service.addToQueue(c);
    service.setCurrentVideo('a');

    service.playNext(d);
    expect(service.queue().map((v) => v.id)).toEqual(['a', 'd', 'b', 'c']);

    // Moving an existing queued item right after current
    service.playNext(c);
    expect(service.queue().map((v) => v.id)).toEqual(['a', 'c', 'd', 'b']);

    // Calling playNext with current video is a no-op
    service.playNext(a);
    expect(service.queue().map((v) => v.id)).toEqual(['a', 'c', 'd', 'b']);
  });

  it('reorders items with reorder, moveUp, and moveDown', () => {
    service.addToQueue(makeVideo('a'));
    service.addToQueue(makeVideo('b'));
    service.addToQueue(makeVideo('c'));

    service.moveDown(0);
    expect(service.queue().map((v) => v.id)).toEqual(['b', 'a', 'c']);

    service.moveUp(2);
    expect(service.queue().map((v) => v.id)).toEqual(['b', 'c', 'a']);

    service.reorder(2, 0);
    expect(service.queue().map((v) => v.id)).toEqual(['a', 'b', 'c']);

    // Out-of-bounds calls are safe no-ops
    service.moveUp(0);
    service.moveDown(2);
    service.reorder(-1, 1);
    service.reorder(0, 99);
    expect(service.queue().map((v) => v.id)).toEqual(['a', 'b', 'c']);
  });

  it('removes by id or index and clears the queue', () => {
    service.addToQueue(makeVideo('a'));
    service.addToQueue(makeVideo('b'));
    service.addToQueue(makeVideo('c'));

    service.removeAt(1);
    expect(service.queue().map((v) => v.id)).toEqual(['a', 'c']);

    service.remove('a');
    expect(service.queue().map((v) => v.id)).toEqual(['c']);

    service.clear();
    expect(service.hasQueue()).toBe(false);
    expect(service.count()).toBe(0);
  });

  it('computes nextUp and advances with skipNext', () => {
    service.addToQueue(makeVideo('a'));
    service.addToQueue(makeVideo('b'));
    service.addToQueue(makeVideo('c'));

    service.setCurrentVideo('a');
    expect(service.currentIndex()).toBe(0);
    expect(service.hasNext()).toBe(true);
    expect(service.nextUp()?.id).toBe('b');

    expect(service.skipNext()?.id).toBe('b');
    expect(service.currentVideoId()).toBe('b');
    expect(service.skipNext()?.id).toBe('c');
    expect(service.hasNext()).toBe(false);
    expect(service.skipNext()).toBeNull();
  });

  it('toggles autoplay through VideoLibraryService', () => {
    service.setAutoplay(true);
    expect(service.autoplay()).toBe(true);
    service.toggleAutoplay();
    expect(service.autoplay()).toBe(false);
    expect(library.autoplay()).toBe(false);
  });
});
