import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { ToastService } from '../../../shared/ui/toast.service';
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
    const toast = TestBed.inject(ToastService);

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
});
