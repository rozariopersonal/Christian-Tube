import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { Video } from '../models/video.model';
import { WatchHistoryEntry, VideoLibraryService } from '../services/video-library.service';
import { HistoryComponent } from './history.component';

const firstVideo: Video = {
  id: 'v1',
  title: 'Grace Alone Sermon',
  thumbnailUrl: 'https://example.com/1.jpg',
  channelId: 'c1',
  channelTitle: 'Faith Chapel',
  viewCount: 1200,
  publishedAt: '2026-01-01T00:00:00Z',
  duration: '12:30',
  isLive: false,
};

const secondVideo: Video = {
  id: 'v2',
  title: 'Morning Worship',
  thumbnailUrl: 'https://example.com/2.jpg',
  channelId: 'c2',
  channelTitle: 'Grace Choir',
  viewCount: 540,
  publishedAt: '2026-01-02T00:00:00Z',
  duration: '4:15',
  isLive: false,
};

describe('HistoryComponent', () => {
  let fixture: ComponentFixture<HistoryComponent>;
  let currentProfileHistory: ReturnType<typeof signal<WatchHistoryEntry[]>>;
  let removeFromHistory: ReturnType<typeof vi.fn>;
  let clearHistory: ReturnType<typeof vi.fn>;
  let toastShow: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    currentProfileHistory = signal<WatchHistoryEntry[]>([
      { video: firstVideo, progressSeconds: 100, durationSeconds: 750, watchedAt: 2000 },
      { video: secondVideo, progressSeconds: 60, durationSeconds: 255, watchedAt: 1000 },
    ]);
    removeFromHistory = vi.fn();
    clearHistory = vi.fn();
    toastShow = vi.fn();

    await TestBed.configureTestingModule({
      imports: [HistoryComponent],
      providers: [
        provideRouter([]),
        {
          provide: VideoLibraryService,
          useValue: {
            currentProfileHistory,
            removeFromHistory,
            clearHistory,
            watchStatus: () => 'unwatched',
            progressFraction: () => 0,
            isWatched: () => false,
            isInProgress: () => false,
          },
        },
        {
          provide: CaToastService,
          useValue: { show: toastShow },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HistoryComponent);
    fixture.detectChanges();
  });

  it('renders currentProfileHistory entries', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('2 videos watched');
    expect(text).toContain('Grace Alone Sermon');
    expect(text).toContain('Morning Worship');
  });

  it('uses singular video label when exactly 1 video is watched', () => {
    currentProfileHistory.set([
      { video: firstVideo, progressSeconds: 100, durationSeconds: 750, watchedAt: 2000 },
    ]);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('1 video watched');
    expect(text).not.toContain('1 videos watched');
  });

  it('shows empty state when currentProfileHistory is empty', () => {
    currentProfileHistory.set([]);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Your watch history is empty');
    expect(fixture.nativeElement.querySelector('.search-input')).toBeNull();
  });

  it('filters by title and channelTitle, shows empty-filter state, and clears search', () => {
    const input = fixture.nativeElement.querySelector('.search-input') as HTMLInputElement;
    input.value = 'choir';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    let text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Morning Worship');
    expect(text).not.toContain('Grace Alone Sermon');

    input.value = 'sermon';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Grace Alone Sermon');
    expect(text).not.toContain('Morning Worship');

    input.value = 'nonexistent';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    text = fixture.nativeElement.textContent as string;
    expect(text).toContain('No matching videos');

    const clearBtn = fixture.nativeElement.querySelector('.clear-btn') as HTMLButtonElement;
    clearBtn.click();
    fixture.detectChanges();

    text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Grace Alone Sermon');
    expect(text).toContain('Morning Worship');
  });

  it('opens confirmation modal before clearing history and shows toast on confirm', () => {
    const clearBtn = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('Clear History'));
    expect(clearBtn).toBeTruthy();

    clearBtn!.click();
    fixture.detectChanges();

    const modal = fixture.nativeElement.querySelector('ca-modal-sheet');
    expect(modal).toBeTruthy();
    expect(clearHistory).not.toHaveBeenCalled();

    const confirmBtn = fixture.nativeElement.querySelector('.confirm-danger button') as HTMLButtonElement;
    confirmBtn.click();
    fixture.detectChanges();

    expect(clearHistory).toHaveBeenCalledTimes(1);
    expect(toastShow).toHaveBeenCalledWith('Watch history cleared', 'success');
    expect(fixture.nativeElement.querySelector('ca-modal-sheet')).toBeNull();
  });

  it('removes a single item and shows toast feedback', () => {
    const removeBtn = fixture.nativeElement.querySelector('.remove-link') as HTMLButtonElement;
    removeBtn.click();
    fixture.detectChanges();

    expect(removeFromHistory).toHaveBeenCalledWith('v1');
    expect(toastShow).toHaveBeenCalledWith('Removed from watch history', 'info');
  });
});
