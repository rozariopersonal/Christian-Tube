import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { AudioTrack } from '../models/audio.model';
import { AudioLibraryService } from './audio-library.service';
import { AudioPlayerService, PLAYBACK_RATES } from './audio-player.service';

function makeTrack(overrides: Partial<AudioTrack> = {}): AudioTrack {
  return {
    id: 'track-1',
    title: 'Grace Alone',
    seriesId: 'series-1',
    seriesTitle: 'Foundations',
    speaker: 'Speaker A',
    durationSeconds: 600,
    audioUrl: 'https://example.com/t1.mp3',
    ...overrides,
  };
}

describe('AudioPlayerService', () => {
  let service: AudioPlayerService;
  const resolveStreamUrl = vi.fn((_id: string, direct?: string) => direct ?? '');
  const enqueueWatchItem = vi.fn();
  const currentUser = signal<unknown>(null);
  const remoteState = signal<unknown>(null);
  const pendingOps = signal<Record<string, boolean>>({});

  beforeEach(() => {
    localStorage.clear();
    resolveStreamUrl.mockClear();
    enqueueWatchItem.mockClear();
    currentUser.set(null);
    remoteState.set(null);
    pendingOps.set({});

    // Stub HTMLAudioElement play() for jsdom/happy-dom
    if (typeof HTMLMediaElement !== 'undefined') {
      vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
      vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
      vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    }

    TestBed.configureTestingModule({
      providers: [
        AudioPlayerService,
        {
          provide: AudioLibraryService,
          useValue: { resolveStreamUrl },
        },
        {
          provide: AuthService,
          useValue: {
            currentUser,
            isAuthenticated: () => currentUser() !== null,
          },
        },
        {
          provide: UserSyncService,
          useValue: {
            remoteState,
            pendingOps,
            enqueueWatchItem,
            userCacheKey: (baseKey: string) =>
              `${baseKey}_${(currentUser() as { id?: string } | null)?.id ?? 'anon'}`,
          },
        },
      ],
    });

    service = TestBed.inject(AudioPlayerService);
  });

  afterEach(() => {
    service.ngOnDestroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('updates playback state from media events and stops at the end-of-track timer', () => {
    const track = makeTrack();
    service.playTrack(track, [track]);
    const audio = service['audio']!;
    audio.dispatchEvent(new Event('waiting'));
    expect(service.isLoading()).toBe(true);
    audio.dispatchEvent(new Event('canplay'));
    expect(service.isLoading()).toBe(false);
    audio.dispatchEvent(new Event('play'));
    expect(service.isPlaying()).toBe(true);
    audio.currentTime = 42;
    audio.dispatchEvent(new Event('timeupdate'));
    expect(service.position()).toBe(42);
    audio.dispatchEvent(new Event('pause'));
    expect(service.isPlaying()).toBe(false);
    expect(service.getSavedPosition(track.id)).toBe(42);
    service.setSleepTimer('end_of_track');
    audio.dispatchEvent(new Event('ended'));
    expect(service.sleepTimerActive()).toBe(false);
    expect(service.position()).toBe(0);
    audio.dispatchEvent(new Event('error'));
    expect(service.error()).toContain('Unable to play');
  });

  it('includes 0.8x in playbackRates and updates playbackRate', () => {
    expect(PLAYBACK_RATES).toEqual([0.8, 1, 1.25, 1.5, 2]);
    service.setRate(0.8);
    expect(service.playbackRate()).toBe(0.8);
  });

  it('persists per-track position, inProgressSeriesIds, and audio_history_ids in localStorage', () => {
    const t1 = makeTrack({ id: 't1', seriesId: 's1', durationSeconds: 300 });
    const t2 = makeTrack({ id: 't2', seriesId: 's2', durationSeconds: 400 });

    service.playTrack(t1, [t1, t2]);
    service.seekTo(120);

    expect(localStorage.getItem('audio_pos_t1_anon')).toBe('120');
    expect(service.getSavedPosition('t1')).toBe(120);
    expect(service.getTrackProgress('t1', 300)).toBe(40);
    expect(service.getRemainingSeconds('t1', 300)).toBe(180);

    expect(service.inProgressSeriesIds()).toEqual(['s1']);
    expect(JSON.parse(localStorage.getItem('audio_in_progress_series_ids_anon')!)).toEqual([
      's1',
    ]);
    expect(service.historyIds()).toEqual(['t1']);
    expect(JSON.parse(localStorage.getItem('audio_history_ids_anon')!)).toEqual(['t1']);

    service.playTrack(t2, [t1, t2]);
    expect(service.inProgressSeriesIds()).toEqual(['s2', 's1']);
    expect(service.historyIds()).toEqual(['t2', 't1']);
    expect(JSON.parse(localStorage.getItem('audio_history_ids_anon')!)).toEqual([
      't2',
      't1',
    ]);
  });

  it('supports queue management: playNow, playNext, addToQueue, removeFromQueue, reorderQueue, clearQueue', () => {
    const t1 = makeTrack({ id: 't1' });
    const t2 = makeTrack({ id: 't2' });
    const t3 = makeTrack({ id: 't3' });
    const t4 = makeTrack({ id: 't4' });

    service.playTrack(t1, [t1, t2]);
    service.addToQueue(t3);
    expect(service.queue().map((t) => t.id)).toEqual(['t1', 't2', 't3']);

    // Duplicate addToQueue is ignored
    service.addToQueue(t3);
    expect(service.queue().map((t) => t.id)).toEqual(['t1', 't2', 't3']);

    // playNext inserts immediately after currentTrack (t1)
    service.playNext(t4);
    expect(service.queue().map((t) => t.id)).toEqual(['t1', 't4', 't2', 't3']);

    // reorderQueue moves index 3 (t3) to index 1
    service.reorderQueue(3, 1);
    expect(service.queue().map((t) => t.id)).toEqual(['t1', 't3', 't4', 't2']);

    // removeFromQueue removes t4
    service.removeFromQueue('t4');
    expect(service.queue().map((t) => t.id)).toEqual(['t1', 't3', 't2']);

    // playNow switches currentTrack to a new track and inserts it in queue
    const t5 = makeTrack({ id: 't5' });
    service.playNow(t5);
    expect(service.currentTrack()?.id).toBe('t5');
    expect(service.queue().some((t) => t.id === 't5')).toBe(true);

    // clearQueue empties queue
    service.clearQueue();
    expect(service.queue()).toEqual([]);
  });

  it('updates queue for a series while preserving tracks from other series', () => {
    const s1t1 = makeTrack({ id: 's1-1', seriesId: 's1' });
    const s1t2 = makeTrack({ id: 's1-2', seriesId: 's1' });
    const s1t3 = makeTrack({ id: 's1-3', seriesId: 's1' });
    const other = makeTrack({ id: 's2-1', seriesId: 's2' });

    service.playTrack(s1t1, [s1t1, other]);
    service.updateQueueForSeries('s1', [s1t1, s1t2, s1t3]);

    expect(service.queue().map((t) => t.id)).toEqual([
      's1-1',
      's1-2',
      's1-3',
      's2-1',
    ]);
  });

  it('clamps seekRelative within [0, duration]', () => {
    const t1 = makeTrack({ id: 't1', durationSeconds: 100 });
    service.playTrack(t1, [t1]);
    service.seekTo(15);

    service.seekRelative(-30);
    expect(service.position()).toBe(0);

    service.seekRelative(30);
    expect(service.position()).toBe(30);

    service.seekRelative(200);
    expect(service.position()).toBe(100);
  });

  it('dismissMiniPlayer clears current track, resets state, and removes audio_last_track', () => {
    const t1 = makeTrack({ id: 't1', durationSeconds: 300 });
    service.playTrack(t1, [t1]);
    service.seekTo(50);
    service.expanded.set(true);
    service.setSleepTimer(15);

    service.dismissMiniPlayer();

    expect(service.currentTrack()).toBeNull();
    expect(service.position()).toBe(0);
    expect(service.duration()).toBe(0);
    expect(service.expanded()).toBe(false);
    expect(service.sleepTimerActive()).toBe(false);
    expect(localStorage.getItem('audio_last_track_anon')).toBeNull();
    // Saved position for the track itself is retained for future resume
    expect(localStorage.getItem('audio_pos_t1_anon')).toBe('50');
  });

  it('manages sleep timer countdown and clears when finished', () => {
    vi.useFakeTimers();
    const t1 = makeTrack({ id: 't1', durationSeconds: 600 });
    service.playTrack(t1, [t1]);
    service.isPlaying.set(true);

    service.setSleepTimer(1);
    expect(service.sleepTimerActive()).toBe(true);
    expect(service.sleepTimerMode()).toBe(1);
    expect(service.sleepTimerRemaining()).toBe(60);

    vi.advanceTimersByTime(10_000);
    expect(service.sleepTimerRemaining()).toBe(50);

    vi.advanceTimersByTime(50_000);
    expect(service.sleepTimerActive()).toBe(false);
    expect(service.sleepTimerRemaining()).toBeNull();
    expect(service.isPlaying()).toBe(false);
  });

  it('supports end_of_track and cancelling sleep timer', () => {
    service.setSleepTimer('end_of_track');
    expect(service.sleepTimerActive()).toBe(true);
    expect(service.sleepTimerMode()).toBe('end_of_track');
    expect(service.sleepTimerRemaining()).toBeNull();

    service.setSleepTimer(null);
    expect(service.sleepTimerActive()).toBe(false);
    expect(service.sleepTimerMode()).toBeNull();
  });

  it('honors explicit startSeconds in playTrack over saved position', () => {
    const t1 = makeTrack({ id: 't1', durationSeconds: 300 });
    localStorage.setItem('audio_pos_t1_anon', '45');

    service.playTrack(t1, [t1], 180);
    expect(service.position()).toBe(180);

    service.playTrack(t1, [t1], 999);
    expect(service.position()).toBe(299);
  });

  it('hands off from video preserving position, title, thumbnail fallback, and expands player', () => {
    const track = makeTrack({
      id: 't-handoff',
      title: '',
      speaker: '',
      thumbnailUrl: undefined,
      coverUrl: undefined,
      durationSeconds: 600,
    });

    const enriched = service.handoffFromVideo(
      {
        id: 'yt-123',
        title: 'Living by Faith',
        thumbnailUrl: 'https://example.com/thumb.jpg',
        channelTitle: 'CFC',
      },
      track,
      142.8,
    );

    expect(enriched.title).toBe('Living by Faith');
    expect(enriched.thumbnailUrl).toBe('https://example.com/thumb.jpg');
    expect(enriched.speaker).toBe('CFC');
    expect(enriched.youtubeVideoId).toBe('yt-123');
    expect(service.currentTrack()?.id).toBe('t-handoff');
    expect(service.position()).toBe(142);
    expect(service.expanded()).toBe(true);
  });

  it('preserves guest playback restored from scoped cache on boot when signed out', () => {
    service.ngOnDestroy();
    TestBed.resetTestingModule();
    localStorage.clear();

    const guestTrack = makeTrack({ id: 'guest-t1', seriesId: 'guest-s1', durationSeconds: 400 });
    localStorage.setItem('audio_last_track_anon', JSON.stringify(guestTrack));
    localStorage.setItem('audio_pos_guest-t1_anon', '95');
    localStorage.setItem('audio_in_progress_series_ids_anon', JSON.stringify(['guest-s1']));
    localStorage.setItem('audio_history_ids_anon', JSON.stringify(['guest-t1']));

    TestBed.configureTestingModule({
      providers: [
        AudioPlayerService,
        { provide: AudioLibraryService, useValue: { resolveStreamUrl } },
        {
          provide: AuthService,
          useValue: {
            currentUser,
            isAuthenticated: () => currentUser() !== null,
          },
        },
        {
          provide: UserSyncService,
          useValue: {
            remoteState,
            pendingOps,
            enqueueWatchItem,
            userCacheKey: (baseKey: string) =>
              `${baseKey}_${(currentUser() as { id?: string } | null)?.id ?? 'anon'}`,
          },
        },
      ],
    });

    service = TestBed.inject(AudioPlayerService);
    TestBed.flushEffects();

    expect(service.currentTrack()?.id).toBe('guest-t1');
    expect(service.position()).toBe(95);
    expect(service.duration()).toBe(400);
    expect(service.inProgressSeriesIds()).toEqual(['guest-s1']);
    expect(service.historyIds()).toEqual(['guest-t1']);
  });

  it('isolates scoped audio caches across account switches and sign-out', () => {
    const u1Track = makeTrack({ id: 'u1-t1', seriesId: 'u1-s1', durationSeconds: 300 });
    const u2Track = makeTrack({ id: 'u2-t2', seriesId: 'u2-s2', durationSeconds: 500 });

    currentUser.set({ id: 'u1' });
    TestBed.flushEffects();
    service.playTrack(u1Track, [u1Track]);
    service.seekTo(80);
    expect(localStorage.getItem('audio_last_track_u1')).toContain('u1-t1');
    expect(localStorage.getItem('audio_pos_u1-t1_u1')).toBe('80');

    // Switch to u2
    currentUser.set({ id: 'u2' });
    TestBed.flushEffects();
    expect(service.currentTrack()).toBeNull();
    expect(service.position()).toBe(0);
    expect(service.inProgressSeriesIds()).toEqual([]);
    expect(service.historyIds()).toEqual([]);

    service.playTrack(u2Track, [u2Track]);
    service.seekTo(150);

    // Sign out -> anon cache is isolated
    currentUser.set(null);
    TestBed.flushEffects();
    expect(service.currentTrack()).toBeNull();
    expect(service.position()).toBe(0);
    expect(service.inProgressSeriesIds()).toEqual([]);
    expect(service.historyIds()).toEqual([]);

    // Switch back to u1 -> restores u1 state
    currentUser.set({ id: 'u1' });
    TestBed.flushEffects();
    expect(service.currentTrack()?.id).toBe('u1-t1');
    expect(service.position()).toBe(80);
    expect(service.inProgressSeriesIds()).toEqual(['u1-s1']);
    expect(service.historyIds()).toEqual(['u1-t1']);
  });
});
