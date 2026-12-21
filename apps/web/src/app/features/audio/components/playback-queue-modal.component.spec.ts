import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AudioTrack } from '../models/audio.model';
import { AudioPlayerService } from '../services/audio-player.service';
import { PlaybackQueueModalComponent } from './playback-queue-modal.component';

describe('PlaybackQueueModalComponent', () => {
  const sampleTrack: AudioTrack = {
    id: 't-1',
    seriesId: 's-1',
    seriesTitle: 'Foundations',
    title: 'Faith Alone',
    speaker: 'Speaker A',
    durationSeconds: 300,
    audioUrl: 'https://example.com/1.mp3',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PlaybackQueueModalComponent],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('renders empty state when queue is empty and closes on Escape', () => {
    const fixture = TestBed.createComponent(PlaybackQueueModalComponent);
    const player = TestBed.inject(AudioPlayerService);
    const closedSpy = vi.fn();
    fixture.componentInstance.closed.subscribe(closedSpy);

    player.queue.set([]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.queue-title-wrap h2')?.textContent?.trim()).toBe('Playback Queue (0 Tracks)');
    expect(root.querySelector('.queue-empty')?.textContent).toContain('Your queue is empty.');
    expect(root.querySelector('.queue-empty-hint')?.textContent).toContain('Play Next');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closedSpy).toHaveBeenCalledOnce();
  });

  it('uses singular track count and descriptive aria-labels for queue actions', () => {
    const fixture = TestBed.createComponent(PlaybackQueueModalComponent);
    const player = TestBed.inject(AudioPlayerService);

    // Flush initial AuthService effect before setting currentTrack
    fixture.detectChanges();
    player.queue.set([sampleTrack]);
    player.currentTrack.set(sampleTrack);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.queue-title-wrap h2')?.textContent?.trim()).toBe('Playback Queue (1 Track)');

    const mainBtn = root.querySelector('.queue-item-main');
    expect(mainBtn?.getAttribute('aria-current')).toBe('true');

    const moveUp = root.querySelector('button[aria-label="Move Faith Alone up"]') as HTMLButtonElement | null;
    expect(moveUp?.disabled).toBe(true);

    const removeBtn = root.querySelector('button[aria-label="Remove Faith Alone from queue"]');
    expect(removeBtn).not.toBeNull();
  });
});
