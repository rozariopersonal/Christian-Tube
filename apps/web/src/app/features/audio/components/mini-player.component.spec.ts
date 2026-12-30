import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { AudioTrack } from '../models/audio.model';
import { AudioPlayerService } from '../services/audio-player.service';
import { MiniPlayerComponent } from './mini-player.component';

describe('MiniPlayerComponent audio-to-video handoff', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MiniPlayerComponent],
      providers: [provideRouter([])],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('navigates to /watch/:id with t query param, pauses audio, collapses sheet, and shows toast', () => {
    const fixture = TestBed.createComponent(MiniPlayerComponent);
    const component = fixture.componentInstance;
    const player = TestBed.inject(AudioPlayerService);
    const router = TestBed.inject(Router);
    const toast = TestBed.inject(CaToastService);

    const track: AudioTrack = {
      id: 't-1',
      seriesId: 's-1',
      seriesTitle: 'Foundations',
      title: 'Faith Alone',
      speaker: 'Speaker A',
      durationSeconds: 600,
      audioUrl: 'https://example.com/a.mp3',
      youtubeVideoId: 'vid-abc',
    };

    player.position.set(125.7);
    player.expanded.set(true);
    const pauseSpy = vi.spyOn(player, 'pause').mockImplementation(() => {});
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const toastSpy = vi.spyOn(toast, 'show');

    component.watchVideo(track);

    expect(pauseSpy).toHaveBeenCalledOnce();
    expect(player.expanded()).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(['/watch', 'vid-abc'], {
      queryParams: { t: 125 },
    });
    expect(toastSpy).toHaveBeenCalledWith('Switched to video at 2:05', 'info');
  });

  it('exposes accessible controls in mini player and closes expanded dialog on Escape', () => {
    const fixture = TestBed.createComponent(MiniPlayerComponent);
    const player = TestBed.inject(AudioPlayerService);

    const track: AudioTrack = {
      id: 't-2',
      seriesId: 's-1',
      seriesTitle: 'Foundations',
      title: 'Grace Alone',
      speaker: 'Speaker B',
      durationSeconds: 300,
      audioUrl: 'https://example.com/b.mp3',
      scriptureBook: 'Ephesians',
      scriptureChapter: 2,
      scriptureVerse: 8,
    };

    // Flush initial AuthService effect before setting currentTrack
    fixture.detectChanges();
    player.currentTrack.set(track);
    player.isPlaying.set(true);
    player.position.set(60);
    player.duration.set(300);
    player.expanded.set(true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const region = root.querySelector('.mini-player');
    expect(region?.getAttribute('role')).toBe('region');

    const expandBtn = root.querySelector('.mini-open-btn') as HTMLButtonElement | null;
    expect(expandBtn?.getAttribute('aria-label')).toBe('Expand player: Grace Alone');

    const playBtn = root.querySelector('.play-btn') as HTMLButtonElement | null;
    expect(playBtn?.getAttribute('aria-label')).toBe('Pause');
    expect(playBtn?.getAttribute('aria-pressed')).toBe('true');

    const dialog = root.querySelector('ca-modal-sheet.full-player dialog');
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(root.textContent).toContain('Grace Alone');

    const seek = root.querySelector('.fp-seek input[type="range"]') as HTMLInputElement | null;
    expect(seek?.getAttribute('aria-label')).toBe('Seek position');
    expect(seek?.getAttribute('aria-valuetext')).toBe('1:00 of 5:00');

    const bibleCta = root.querySelector('.cta-chip');
    expect(bibleCta?.textContent).toContain('Read Ephesians 2:8 in Bible Reader');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(player.expanded()).toBe(false);
  });

  it('does not collapse expanded player on Escape when a child modal is open', () => {
    const fixture = TestBed.createComponent(MiniPlayerComponent);
    const component = fixture.componentInstance;
    const player = TestBed.inject(AudioPlayerService);

    player.expanded.set(true);
    component.showQueue.set(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(player.expanded()).toBe(true);
  });

  it('shows series title in collapsed bar, loading spinner, and disables prev/next at queue bounds', () => {
    const fixture = TestBed.createComponent(MiniPlayerComponent);
    const player = TestBed.inject(AudioPlayerService);

    const track1: AudioTrack = {
      id: 't-1',
      seriesId: 's-1',
      seriesTitle: 'Romans Study',
      title: 'Chapter 1',
      speaker: 'Speaker A',
      durationSeconds: 600,
      audioUrl: 'https://example.com/1.mp3',
    };
    const track2: AudioTrack = {
      ...track1,
      id: 't-2',
      title: 'Chapter 2',
    };

    fixture.detectChanges();
    player.currentTrack.set(track1);
    player.queue.set([track1, track2]);
    player.expanded.set(true);
    player.isLoading.set(true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.mini-series')?.textContent?.trim()).toBe('Romans Study');
    expect(root.querySelector('.play-btn .mini-spinner')).not.toBeNull();
    expect(root.querySelector('.fp-play-btn .fp-spinner')).not.toBeNull();

    const prevBtn = root.querySelector('button[aria-label="Previous track"]') as HTMLButtonElement;
    const nextBtn = root.querySelector('button[aria-label="Next track"]') as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    player.currentTrack.set(track2);
    player.isLoading.set(false);
    fixture.detectChanges();
    expect(prevBtn.disabled).toBe(false);
    expect(nextBtn.disabled).toBe(true);
  });

  it('triggers playback rate, sleep timer, queue, retry, and CTA actions in expanded sheet', () => {
    const fixture = TestBed.createComponent(MiniPlayerComponent);
    const component = fixture.componentInstance;
    const player = TestBed.inject(AudioPlayerService);

    const track: AudioTrack = {
      id: 't-3',
      seriesId: 's-1',
      seriesTitle: 'Grace Series',
      title: 'Faith Work',
      speaker: 'Speaker C',
      durationSeconds: 200,
      audioUrl: 'https://example.com/c.mp3',
      youtubeVideoId: 'yt-123',
      scriptureBook: 'John',
      scriptureChapter: 3,
      scriptureVerse: 16,
    };

    fixture.detectChanges();
    player.currentTrack.set(track);
    player.error.set('Stream interrupted');
    player.expanded.set(true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const rateBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('.rate-row ca-chip button.chip-main'))
      .find((b) => b.textContent?.includes('1.5x'));
    rateBtn?.click();

    const retryBtn = root.querySelector<HTMLButtonElement>('.retry-btn button');
    retryBtn?.click();

    const chips = Array.from(root.querySelectorAll<HTMLButtonElement>('.fp-utility-row ca-chip button.chip-main'));
    chips[0]?.click(); // Sleep timer
    expect(component.showSleepTimer()).toBe(true);
    chips[1]?.click(); // Queue
    expect(component.showQueue()).toBe(true);
    chips[2]?.click(); // Share
    const router = (component as unknown as { router: { navigate: (...a: unknown[]) => unknown } }).router;
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    chips[3]?.click(); // View Series
    fixture.detectChanges();
    expect(player.expanded()).toBe(false);
    expect(navSpy).toHaveBeenCalled();

    player.expanded.set(true);
    fixture.detectChanges();
    const ctaBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('.fp-cta-row ca-button button'));
    ctaBtns[0]?.click(); // Watch Video
    ctaBtns[1]?.click(); // Open Bible Reader
    expect(navSpy).toHaveBeenCalledTimes(3);
  });
});
