import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import { AudioTrack } from '../models/audio.model';
import { AudioLibraryService } from './audio-library.service';
import { AudioPlayerService, MAX_AUDIO_QUEUE_SIZE } from './audio-player.service';

class MockAudioElement {
  src = '';
  preload = 'auto';
  currentTime = 0;
  duration = 0;
  playbackRate = 1;
  volume = 1;
  muted = false;
  paused = true;

  private listeners = new Map<string, Set<EventListener>>();
  playImpl: () => Promise<void> = async () => {
    this.paused = false;
    this.emit('play');
    this.emit('playing');
  };

  addEventListener(type: string, cb: EventListener): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(cb);
  }

  removeEventListener(type: string, cb: EventListener): void {
    this.listeners.get(type)?.delete(cb);
  }

  emit(type: string): void {
    const ev = new Event(type);
    for (const cb of this.listeners.get(type) ?? []) {
      cb(ev);
    }
  }

  load(): void {
    // no-op
  }

  removeAttribute(name: string): void {
    if (name === 'src') this.src = '';
  }

  play(): Promise<void> {
    return this.playImpl();
  }

  pause(): void {
    this.paused = true;
    this.emit('pause');
  }
}

function makeTrack(id: string, overrides: Partial<AudioTrack> = {}): AudioTrack {
  return {
    id,
    title: `Track ${id}`,
    seriesId: 'ser-1',
    seriesTitle: 'Sermons on Grace',
    durationSeconds: 300,
    audioUrl: `https://cdn.example.org/${id}.mp3`,
    streamUrl: `https://cdn.example.org/${id}.mp3`,
    coverUrl: `https://cdn.example.org/${id}.jpg`,
    ...overrides,
  };
}

describe('AudioPlayerService & Unified Sync', () => {
  let httpMock: HttpTestingController;
  let mockAudio: MockAudioElement;
  let originalAudio: typeof Audio;
  let originalMediaMetadata: typeof MediaMetadata | undefined;
  let originalMediaSessionDescriptor: PropertyDescriptor | undefined;
  let mediaSessionActions: Record<string, MediaSessionActionHandler | null>;
  let mockMediaSession: {
    metadata: MediaMetadata | null;
    playbackState: MediaSessionPlaybackState;
    setActionHandler: ReturnType<typeof vi.fn>;
    setPositionState: ReturnType<typeof vi.fn>;
  };
  let lastMetadataInit: MediaMetadataInit | null;

  beforeEach(() => {
    localStorage.clear();
    mockAudio = new MockAudioElement();
    originalAudio = globalThis.Audio;
    (globalThis as unknown as { Audio: new () => MockAudioElement }).Audio = function () {
      return mockAudio;
    } as unknown as new () => MockAudioElement;

    lastMetadataInit = null;
    originalMediaMetadata = globalThis.MediaMetadata;
    (globalThis as unknown as { MediaMetadata: unknown }).MediaMetadata = class FakeMediaMetadata {
      title: string;
      artist: string;
      album: string;
      artwork: MediaImage[];
      constructor(init: MediaMetadataInit = {}) {
        lastMetadataInit = { ...init };
        this.title = init.title ?? '';
        this.artist = init.artist ?? '';
        this.album = init.album ?? '';
        this.artwork = [...(init.artwork ?? [])];
      }
    };

    mediaSessionActions = {};
    mockMediaSession = {
      metadata: null,
      playbackState: 'none',
      setActionHandler: vi.fn((action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
        mediaSessionActions[action] = handler;
      }),
      setPositionState: vi.fn(),
    };
    originalMediaSessionDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      value: mockMediaSession,
    });

    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpMock.verify();
    localStorage.clear();
    TestBed.resetTestingModule();
    (globalThis as unknown as { Audio: typeof Audio }).Audio = originalAudio;
    if (originalMediaMetadata) {
      (globalThis as unknown as { MediaMetadata: typeof MediaMetadata }).MediaMetadata =
        originalMediaMetadata;
    } else {
      delete (globalThis as unknown as { MediaMetadata?: unknown }).MediaMetadata;
    }
    if (originalMediaSessionDescriptor) {
      Object.defineProperty(navigator, 'mediaSession', originalMediaSessionDescriptor);
    } else {
      delete (navigator as unknown as { mediaSession?: unknown }).mediaSession;
    }
  });

  it('sets navigator.mediaSession metadata with ZERO artist and registers all 7 action handlers', async () => {
    const player = TestBed.inject(AudioPlayerService);
    const t1 = makeTrack('t1');
    const t2 = makeTrack('t2');

    player.playTrack(t1, [t1, t2]);
    await Promise.resolve();

    expect(mockMediaSession.metadata).not.toBeNull();
    expect(lastMetadataInit).not.toBeNull();
    expect(lastMetadataInit!.title).toBe('Track t1');
    expect(lastMetadataInit!.album).toBe('Sermons on Grace');
    expect(lastMetadataInit!.artwork).toEqual([{ src: 'https://cdn.example.org/t1.jpg' }]);
    // Strictly zero `artist` field
    expect('artist' in lastMetadataInit!).toBe(false);

    for (const action of [
      'play',
      'pause',
      'seekbackward',
      'seekforward',
      'previoustrack',
      'nexttrack',
      'seekto',
    ]) {
      expect(typeof mediaSessionActions[action]).toBe('function');
    }

    // Exercise seekto / seekforward / seekbackward / pause / nexttrack handlers
    mockAudio.duration = 300;
    mockAudio.emit('loadedmetadata');
    mediaSessionActions['seekto']!({ action: 'seekto', seekTime: 100 });
    expect(player.position()).toBe(100);
    mediaSessionActions['seekforward']!({ action: 'seekforward', seekOffset: 30 });
    expect(player.position()).toBe(130);
    mediaSessionActions['seekbackward']!({ action: 'seekbackward', seekOffset: 10 });
    expect(player.position()).toBe(120);
    mediaSessionActions['pause']!({ action: 'pause' });
    expect(player.isPlaying()).toBe(false);
    mediaSessionActions['nexttrack']!({ action: 'nexttrack' });
    await Promise.resolve();
    expect(player.currentTrack()?.id).toBe('t2');
  });

  it('tries fallbackUrls and performs a single expiry refresh on media error without infinite loop', async () => {
    const player = TestBed.inject(AudioPlayerService);
    const library = TestBed.inject(AudioLibraryService);
    const resolveSpy = vi.spyOn(library, 'resolveStreamUrl');

    const audioComTrack = makeTrack('ac-1', {
      audioUrl: 'https://audio.com/channel/audio/5551234',
      streamUrl: undefined,
    });

    const attemptedSrcs: string[] = [];
    mockAudio.playImpl = async () => {
      attemptedSrcs.push(mockAudio.src);
      if (attemptedSrcs.length <= 2) {
        throw new Error('403 Expired');
      }
      mockAudio.paused = false;
      mockAudio.emit('play');
    };

    player.playTrack(audioComTrack);

    // First backend resolution returns primary + 1 fallback
    const req1 = httpMock.expectOne(
      (r) => r.url.endsWith('/api/audio/stream/ac-1') && !r.params.has('contractVersion'),
    );
    req1.flush({
      trackId: 'ac-1',
      streamUrl: 'https://s3.example/primary-expired.mp3',
      fallbackUrls: ['https://s3.example/fallback-expired.mp3'],
    });

    await new Promise((r) => setTimeout(r, 0));

    // After both primary and fallback fail, triggers single expiry refresh
    const req2 = httpMock.expectOne(
      (r) => r.url.endsWith('/api/audio/stream/ac-1') && !r.params.has('contractVersion'),
    );
    req2.flush({
      trackId: 'ac-1',
      streamUrl: 'https://s3.example/refreshed-ok.mp3',
      fallbackUrls: [],
    });

    await new Promise((r) => setTimeout(r, 0));

    expect(attemptedSrcs).toEqual([
      'https://s3.example/primary-expired.mp3',
      'https://s3.example/fallback-expired.mp3',
      'https://s3.example/refreshed-ok.mp3',
    ]);
    expect(resolveSpy).toHaveBeenCalledTimes(2);
    expect(resolveSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'ac-1' }),
      { forceRefresh: true },
    );
    expect(player.isPlaying()).toBe(true);
    expect(player.error()).toBeNull();
  });

  it('supports repeat modes (off, all, one) and shuffle toggle preserving current track', async () => {
    const player = TestBed.inject(AudioPlayerService);
    const tracks = [makeTrack('a'), makeTrack('b'), makeTrack('c')];

    player.playTrack(tracks[0], tracks);
    await Promise.resolve();

    // Repeat ONE replays same track on ended
    player.setRepeatMode('one');
    player.seekTo(120);
    mockAudio.emit('ended');
    await Promise.resolve();
    expect(player.currentTrack()?.id).toBe('a');
    expect(player.position()).toBe(0);

    // Repeat ALL wraps from last track back to first
    player.setRepeatMode('all');
    player.playTrack(tracks[2], tracks);
    await Promise.resolve();
    mockAudio.emit('ended');
    await Promise.resolve();
    expect(player.currentTrack()?.id).toBe('a');

    // Shuffle keeps active track at index 0 and unshuffle restores original order
    player.playTrack(tracks[1], tracks);
    await Promise.resolve();
    expect(player.queueIndex()).toBe(1);

    player.toggleShuffle();
    expect(player.shuffleEnabled()).toBe(true);
    expect(player.queue()[0].id).toBe('b');
    expect(player.queueIndex()).toBe(0);

    player.toggleShuffle();
    expect(player.shuffleEnabled()).toBe(false);
    expect(player.queue().map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(player.queueIndex()).toBe(1);
  });

  it('supports sleep timer countdown and endOfTrack mode', async () => {
    vi.useFakeTimers();
    const player = TestBed.inject(AudioPlayerService);
    const tracks = [makeTrack('s1'), makeTrack('s2')];

    player.playTrack(tracks[0], tracks);
    await Promise.resolve();
    expect(player.isPlaying()).toBe(true);

    // 15m countdown
    player.setSleepTimer('15m');
    expect(player.sleepTimerMode()).toBe('15m');
    expect(player.sleepTimerRemainingSec()).toBe(900);

    vi.advanceTimersByTime(5_000);
    expect(player.sleepTimerRemainingSec()).toBe(895);

    vi.advanceTimersByTime(895_000);
    expect(player.sleepTimerMode()).toBe('off');
    expect(player.sleepTimerRemainingSec()).toBe(0);
    expect(player.isPlaying()).toBe(false);

    // endOfTrack pauses on ended without advancing to next track
    player.playTrack(tracks[0], tracks);
    await Promise.resolve();
    player.setSleepTimer('endOfTrack');
    mockAudio.emit('ended');
    expect(player.currentTrack()?.id).toBe('s1');
    expect(player.isPlaying()).toBe(false);
    expect(player.sleepTimerMode()).toBe('off');
  });

  it('freezes queue up to 200 tracks with queueEntryId and supports reorder, remove, playNext, addToQueue', async () => {
    const player = TestBed.inject(AudioPlayerService);
    const largeList = Array.from({ length: 250 }, (_, i) => makeTrack(`t-${i}`));

    player.playTrack(largeList[0], largeList);
    await Promise.resolve();

    // Mutating caller array does not affect frozen queue
    largeList.push(makeTrack('mutated'));
    expect(player.queue().length).toBe(MAX_AUDIO_QUEUE_SIZE);
    const entryIds = new Set(player.queue().map((e) => e.queueEntryId));
    expect(entryIds.size).toBe(MAX_AUDIO_QUEUE_SIZE);

    // Small queue operations
    const small = [makeTrack('q1'), makeTrack('q2'), makeTrack('q3')];
    player.playTrack(small[0], small);
    await Promise.resolve();

    player.playNext(makeTrack('q-next'));
    expect(player.queue().map((t) => t.id)).toEqual(['q1', 'q-next', 'q2', 'q3']);

    player.addToQueue(makeTrack('q-end'));
    expect(player.queue().map((t) => t.id)).toEqual(['q1', 'q-next', 'q2', 'q3', 'q-end']);

    player.reorderQueue(3, 1);
    expect(player.queue().map((t) => t.id)).toEqual(['q1', 'q3', 'q-next', 'q2', 'q-end']);

    player.removeFromQueue(1);
    expect(player.queue().map((t) => t.id)).toEqual(['q1', 'q-next', 'q2', 'q-end']);
  });

  it('supports seekRelative, playbackRate persistence, auto-mark played at >=95%, and stopAndDismiss', async () => {
    const player = TestBed.inject(AudioPlayerService);
    const track = makeTrack('p1', { durationSeconds: 100 });

    player.playTrack(track);
    await Promise.resolve();

    mockAudio.duration = 100;
    mockAudio.emit('loadedmetadata');

    player.seekRelative(30);
    expect(player.position()).toBe(30);
    player.seekRelative(-10);
    expect(player.position()).toBe(20);

    player.setRate(1.5);
    expect(player.playbackRate()).toBe(1.5);
    expect(localStorage.getItem('ct_audio_playback_rate')).toBe('1.5');
    player.setRate(3.5); // clamped to 2.0
    expect(player.playbackRate()).toBe(2);

    // Auto-mark played at >= 95%
    mockAudio.currentTime = 96;
    mockAudio.emit('timeupdate');
    expect(player.isTrackPlayed('p1')).toBe(true);

    // stopAndDismiss persists dismissed state
    player.stopAndDismiss();
    expect(player.currentTrack()).toBeNull();
    expect(player.queue()).toEqual([]);
    expect(localStorage.getItem('ct_audio_player_dismissed')).toBe('1');
  });

  it('handles keyboard shortcuts and ignores events from input/textarea/select/contentEditable', async () => {
    const player = TestBed.inject(AudioPlayerService);
    player.playTrack(makeTrack('k1'));
    await Promise.resolve();
    mockAudio.duration = 200;
    mockAudio.emit('loadedmetadata');
    player.seekTo(50);

    const makeKeyEvent = (key: string, target: EventTarget | null) => {
      const ev = new KeyboardEvent('keydown', { key, cancelable: true });
      Object.defineProperty(ev, 'target', { value: target });
      return ev;
    };

    // Ignored on INPUT, TEXTAREA, SELECT, contentEditable
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const select = document.createElement('select');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');

    expect(player.handleKeydown(makeKeyEvent(' ', input))).toBe(false);
    expect(player.handleKeydown(makeKeyEvent('ArrowRight', textarea))).toBe(false);
    expect(player.handleKeydown(makeKeyEvent('ArrowLeft', select))).toBe(false);
    expect(player.handleKeydown(makeKeyEvent('m', editable))).toBe(false);
    expect(player.isPlaying()).toBe(true);
    expect(player.position()).toBe(50);
    expect(player.isMuted()).toBe(false);

    // Handled on non-editable target
    const div = document.createElement('div');
    expect(player.handleKeydown(makeKeyEvent('ArrowRight', div))).toBe(true);
    expect(player.position()).toBe(60);
    expect(player.handleKeydown(makeKeyEvent('ArrowLeft', div))).toBe(true);
    expect(player.position()).toBe(50);
    expect(player.handleKeydown(makeKeyEvent('m', div))).toBe(true);
    expect(player.isMuted()).toBe(true);
    expect(player.handleKeydown(makeKeyEvent(' ', div))).toBe(true);
    expect(player.isPlaying()).toBe(false);

    // W-3: Ignored on /watch/ and /shorts routes so video/shorts shortcuts do not conflict
    const originalPath = window.location.pathname;
    try {
      window.history.pushState({}, '', '/watch/vid-123');
      expect(player.handleKeydown(makeKeyEvent(' ', div))).toBe(false);
      expect(player.handleKeydown(makeKeyEvent('m', div))).toBe(false);
      expect(player.handleKeydown(makeKeyEvent('ArrowLeft', div))).toBe(false);
      expect(player.handleKeydown(makeKeyEvent('ArrowRight', div))).toBe(false);
      expect(player.isPlaying()).toBe(false);
      expect(player.isMuted()).toBe(true);
      expect(player.position()).toBe(50);

      window.history.pushState({}, '', '/shorts');
      expect(player.handleKeydown(makeKeyEvent(' ', div))).toBe(false);
      expect(player.handleKeydown(makeKeyEvent('ArrowRight', div))).toBe(false);
      expect(player.position()).toBe(50);
    } finally {
      window.history.pushState({}, '', originalPath || '/');
    }
  });

  it('syncs unified likes, watch later, audio history, and audio preferences via UserSyncService', async () => {
    const auth = TestBed.inject(AuthService);
    const userSync = TestBed.inject(UserSyncService);
    const prefs = TestBed.inject(ContentPreferencesService);
    const videoLib = TestBed.inject(VideoLibraryService);

    auth.currentUser.set({ id: 'u-sync', email: 'u@example.com', displayName: 'U' });
    TestBed.flushEffects();
    await Promise.resolve();

    httpMock
      .expectOne((r) => r.url.endsWith('/api/user/state'))
      .flush({ serverTime: Date.now() });
    await Promise.resolve();

    // Unified likes & watch later & audio history
    expect(videoLib.toggleLike('trk-99', 'audio')).toBe(true);
    expect(videoLib.isLiked('trk-99', 'audio')).toBe(true);
    expect(videoLib.isLiked('trk-99', 'video')).toBe(false);

    expect(videoLib.toggleLike('vid-99', 'video')).toBe(true);
    expect(videoLib.isLiked('vid-99', 'video')).toBe(true);

    expect(
      videoLib.toggleWatchLater({ id: 'trk-ll', title: 'Listen Later Track' }, 'audio'),
    ).toBe(true);
    expect(videoLib.isInWatchLater('trk-ll', 'audio')).toBe(true);

    videoLib.recordAudioHistory({
      trackId: 'trk-h1',
      title: 'Played Sermon',
      progressSeconds: 45,
      durationSeconds: 300,
    });
    expect(videoLib.audioHistory()[0].trackId).toBe('trk-h1');

    // Audio preferences sync
    prefs.setAudioNavigationPlayback('pause');
    prefs.setAudioPlaybackSpeed(1.25);
    prefs.setAudioHistoryClearBefore(1700000000000);
    prefs.setVideoBackgroundAudioHandoff(false);

    expect(prefs.audioNavigationPlayback()).toBe('pause');
    expect(prefs.audioPlaybackSpeed()).toBe(1.25);
    expect(prefs.audioHistoryClearBefore()).toBe(1700000000000);
    expect(prefs.videoBackgroundAudioHandoff()).toBe(false);

    // Flush batched watch items & preferences
    const batchReqs = httpMock.match((r) => r.url.endsWith('/api/user/watch-items/batch'));
    expect(batchReqs.length).toBeGreaterThan(0);
    const sentTypes = batchReqs.flatMap((r) =>
      (r.request.body.items as Array<{ itemType: string }>).map((i) => i.itemType),
    );
    expect(sentTypes).toContain('audio_like');
    expect(sentTypes).toContain('video_like');
    expect(sentTypes).toContain('audio_listen_later');
    expect(sentTypes).toContain('audio_history');
    for (const req of batchReqs) {
      req.flush({
        results: (req.request.body.items as Array<{ opId: string }>).map((i) => ({
          opId: i.opId,
          status: 'ok',
        })),
      });
    }
    await Promise.resolve();

    const prefReqs = httpMock.match((r) => r.url.endsWith('/api/user/preferences'));
    expect(prefReqs.length).toBeGreaterThan(0);
    for (const req of prefReqs) {
      req.flush(req.request.body);
    }
    await Promise.resolve();
    httpMock.match((r) => r.url.includes('manifest.json')).forEach((r) => r.flush({}));
  });
});
