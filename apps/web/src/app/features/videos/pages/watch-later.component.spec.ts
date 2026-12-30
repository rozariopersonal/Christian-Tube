import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { Video } from '../models/video.model';
import { VideoLibraryService } from '../services/video-library.service';
import { WatchLaterComponent } from './watch-later.component';

function makeVideo(id: string, title = `Sermon ${id}`, channelTitle = 'Grace Church'): Video {
  return {
    id,
    title,
    thumbnailUrl: `https://example.com/${id}.jpg`,
    channelId: 'ch-1',
    channelTitle,
    viewCount: 100,
    publishedAt: '2026-01-01T00:00:00.000Z',
    duration: '10:00',
    isLive: false,
  };
}

describe('WatchLaterComponent', () => {
  let fixture: ComponentFixture<WatchLaterComponent>;
  let library: VideoLibraryService;
  let toast: CaToastService;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [WatchLaterComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    library = TestBed.inject(VideoLibraryService);
    toast = TestBed.inject(CaToastService);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(WatchLaterComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    toast.clear();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('shows empty state when no videos are saved and fixes singular/plural count', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No saved videos');
    expect(el.textContent).toContain('0 saved videos');

    library.toggleWatchLater(makeVideo('v1', 'Grace Teaching'));
    fixture.detectChanges();
    expect(el.textContent).toContain('1 saved video');
    expect(el.textContent).not.toContain('1 saved videos');
  });

  it('supports filtering, queue all, play all, and remove with undo', () => {
    const v1 = makeVideo('v1', 'Morning Prayer', 'Chapel');
    const v2 = makeVideo('v2', 'Evening Worship', 'Grace Church');
    library.toggleWatchLater(v1);
    library.toggleWatchLater(v2);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.saved-item')).toHaveLength(2);

    // Filter matching
    fixture.componentInstance.searchQuery.set('chapel');
    fixture.detectChanges();
    expect(el.querySelectorAll('.saved-item')).toHaveLength(1);
    expect(el.textContent).toContain('1 of 2 saved videos');

    // Filter non-matching
    fixture.componentInstance.searchQuery.set('no-such-video');
    fixture.detectChanges();
    expect(el.textContent).toContain('No matching videos');
    fixture.componentInstance.searchQuery.set('');
    fixture.detectChanges();

    // Queue All
    fixture.componentInstance.queueAll();
    expect(library.queue().map((v) => v.id)).toEqual(['v2', 'v1']);
    expect(toast.toasts().at(-1)?.tone).toBe('success');

    // Play All
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture.componentInstance.playAll();
    expect(navSpy).toHaveBeenCalledWith(['/watch', 'v2']);
    expect(library.queue().map((v) => v.id)).toEqual(['v1']);

    // Remove with undo
    fixture.componentInstance.removeVideo(v1);
    fixture.detectChanges();
    expect(library.isWatchLater('v1')).toBe(false);
    expect(el.querySelector('.undo-banner')).not.toBeNull();

    fixture.componentInstance.undoRemove();
    fixture.detectChanges();
    expect(library.isWatchLater('v1')).toBe(true);
    expect(el.querySelector('.undo-banner')).toBeNull();
  });
});
