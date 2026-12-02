import {
  Injectable,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { clampAudioPlaybackSpeed } from '../../../core/services/content-preferences.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import {
  AudioDrawerTab,
  AudioQueueEntry,
  AudioRepeatMode,
  AudioSleepTimerMode,
  AudioTrack,
  normalizeAudioTrack,
} from '../models/audio.model';
import { AudioLibraryService } from './audio-library.service';

const KEY_LAST_TRACK = 'audio_last_track';
const KEY_PLAYBACK_RATE = 'ct_audio_playback_rate';
const KEY_REPEAT_MODE = 'ct_audio_repeat_mode';
const KEY_VOLUME = 'ct_audio_volume';
const KEY_DISMISSED = 'ct_audio_player_dismissed';
const KEY_PLAYED_TRACKS = 'ct_audio_played_tracks';

export const MAX_AUDIO_QUEUE_SIZE = 200;

const SLEEP_TIMER_MINUTES: Record<Exclude<AudioSleepTimerMode, 'off' | 'endOfTrack'>, number> = {
  '15m': 15,
  '30m': 30,
  '45m': 45,
  '60m': 60,
};

@Injectable({ providedIn: 'root' })
export class AudioPlayerService implements OnDestroy {
  private readonly library = inject(AudioLibraryService);
  private readonly auth = inject(AuthService);
  private readonly userSync = inject(UserSyncService);
  private readonly audio = typeof Audio !== 'undefined' ? new Audio() : null;

  private lastPushedAt = 0;
  private lastPushedTrackId: string | null = null;
  private lastPushedPos = 0;
  private pendingSeekSeconds: number | null = null;
  private queueEntrySeq = 0;
  private playRequestSeq = 0;
  private unshuffledQueue: AudioQueueEntry[] = [];
  private sleepTimerInterval: ReturnType<typeof setInterval> | null = null;

  // Stream resolution fallback & single expiry refresh state
  private streamCandidates: string[] = [];
  private streamCandidateIndex = 0;
  private hasRefreshedExpiredStream = false;
  private autoMarkedTrackId: string | null = null;

  readonly currentTrack = signal<AudioTrack | null>(
    this.isDismissedPersisted() ? null : this.readLastTrack(),
  );
  readonly queue = signal<AudioQueueEntry[]>([]);
  readonly queueIndex = signal<number>(-1);
  readonly isPlaying = signal<boolean>(false);
  readonly isLoading = signal<boolean>(false);
  readonly position = signal<number>(0);
  readonly duration = signal<number>(0);
  readonly playbackRate = signal<number>(this.readPlaybackRate());
  readonly repeatMode = signal<AudioRepeatMode>(this.readRepeatMode());
  readonly shuffleEnabled = signal<boolean>(false);
  readonly sleepTimerMode = signal<AudioSleepTimerMode>('off');
  readonly sleepTimerRemainingSec = signal<number>(0);
  readonly volume = signal<number>(this.readVolume());
  readonly isMuted = signal<boolean>(false);
  readonly expanded = signal<boolean>(false);
  readonly activeDrawerTab = signal<AudioDrawerTab>(null);
  readonly error = signal<string | null>(null);
  readonly playedTrackIds = signal<Set<string>>(this.readPlayedTrackIds());

  readonly progressPercent = computed(() => {
    const d = this.duration();
    return d > 0 ? Math.min(100, (this.position() / d) * 100) : 0;
  });

  constructor() {
    this.registerMediaSessionHandlers();

    effect(() => {
      const user = this.auth.currentUser();
      const audioPb = this.userSync.remoteState()?.audioPlayback;
      untracked(() => {
        if (!user) {
          if (this.audio && !this.audio.paused) {
            this.audio.pause();
          }
          if (this.currentTrack() !== null) {
            this.currentTrack.set(null);
            this.queue.set([]);
            this.queueIndex.set(-1);
            this.position.set(0);
            this.duration.set(0);
          }
          return;
        }
        if (!audioPb || this.isPlaying() || this.isDismissedPersisted()) return;
        if (this.userSync.pendingOps()['audio_playback:audio']) return;

        let parsedTrack: AudioTrack | null = null;
        if (audioPb.payloadJson) {
          try {
            const raw = JSON.parse(audioPb.payloadJson) as Record<string, unknown>;
            parsedTrack = normalizeAudioTrack(raw);
          } catch {
            parsedTrack = null;
          }
        }
        if (!parsedTrack && !audioPb.trackId) return;
        const track: AudioTrack = parsedTrack ?? {
          id: audioPb.trackId ?? '',
          seriesId: '',
          seriesTitle: '',
          title: 'Audio Track',
          audioUrl: '',
          durationSeconds: audioPb.durationSeconds ?? 0,
        };
        this.currentTrack.set(track);
        this.saveLastTrack(track);
        this.updateMediaSessionMetadata(track);
        if (audioPb.positionSeconds > 0) {
          this.position.set(audioPb.positionSeconds);
          this.pendingSeekSeconds = audioPb.positionSeconds;
        }
        if (audioPb.durationSeconds > 0) {
          this.duration.set(audioPb.durationSeconds);
        }
      });
    });

    if (this.audio) {
      this.audio.preload = 'auto';
      this.audio.volume = this.volume();
      this.audio.playbackRate = this.playbackRate();

      this.audio.addEventListener('loadstart', () => {
        this.isLoading.set(true);
      });
      this.audio.addEventListener('canplay', () => {
        this.isLoading.set(false);
      });
      this.audio.addEventListener('waiting', () => {
        this.isLoading.set(true);
      });
      this.audio.addEventListener('playing', () => {
        this.isLoading.set(false);
        this.error.set(null);
        this.isPlaying.set(true);
        this.updateMediaSessionPlaybackState('playing');
      });
      this.audio.addEventListener('timeupdate', () => {
        const pos = this.audio!.currentTime || 0;
        const dur = this.audio!.duration || this.duration() || this.currentTrack()?.durationSeconds || 0;
        this.position.set(pos);
        if (dur > 0 && Number.isFinite(dur)) {
          this.duration.set(dur);
          this.checkAutoMarkPlayed(pos, dur);
        }
        this.updateMediaSessionPositionState();
        this.pushRemotePlayback(false);
      });
      this.audio.addEventListener('loadedmetadata', () => {
        this.duration.set(
          this.audio!.duration || this.currentTrack()?.durationSeconds || 0,
        );
        if (this.pendingSeekSeconds !== null && this.pendingSeekSeconds > 0) {
          this.audio!.currentTime = this.pendingSeekSeconds;
          this.position.set(this.pendingSeekSeconds);
          this.pendingSeekSeconds = null;
        }
        this.updateMediaSessionPositionState();
      });
      this.audio.addEventListener('play', () => {
        this.error.set(null);
        this.isPlaying.set(true);
        this.updateMediaSessionPlaybackState('playing');
        this.pushRemotePlayback(true);
      });
      this.audio.addEventListener('pause', () => {
        this.isPlaying.set(false);
        this.isLoading.set(false);
        this.updateMediaSessionPlaybackState('paused');
        this.pushRemotePlayback(true);
      });
      this.audio.addEventListener('ended', () => {
        const cur = this.currentTrack();
        if (cur) {
          this.markPlayed(cur.id);
        }
        this.next(true);
      });
      this.audio.addEventListener('error', () => {
        void this.handleMediaError();
      });
    }
  }

  ngOnDestroy(): void {
    this.clearSleepTimerInterval();
  }

  playTrack(track: AudioTrack, queue: AudioTrack[] = []): void {
    const cleanTrack = normalizeAudioTrack(track as unknown as Record<string, unknown>);
    this.clearDismissedFlag();
    this.error.set(null);
    this.pendingSeekSeconds = null;
    this.autoMarkedTrackId = null;
    this.hasRefreshedExpiredStream = false;
    this.streamCandidates = [];
    this.streamCandidateIndex = 0;

    if (queue.length > 0) {
      const frozen = this.buildFrozenQueue(queue);
      let idx = frozen.findIndex((t) => t.id === cleanTrack.id);
      if (idx < 0) {
        const entry = this.toQueueEntry(cleanTrack);
        const withTrack = [entry, ...frozen].slice(0, MAX_AUDIO_QUEUE_SIZE);
        this.unshuffledQueue = [...withTrack];
        if (this.shuffleEnabled()) {
          const shuffled = this.shuffleAroundIndex(withTrack, 0);
          this.queue.set(shuffled);
          this.queueIndex.set(0);
        } else {
          this.queue.set(withTrack);
          this.queueIndex.set(0);
        }
        this.currentTrack.set(entry);
      } else {
        this.unshuffledQueue = [...frozen];
        if (this.shuffleEnabled()) {
          const shuffled = this.shuffleAroundIndex(frozen, idx);
          this.queue.set(shuffled);
          this.queueIndex.set(0);
          this.currentTrack.set(shuffled[0]);
        } else {
          this.queue.set(frozen);
          this.queueIndex.set(idx);
          this.currentTrack.set(frozen[idx]);
        }
      }
    } else {
      const existingQueue = this.queue();
      const existingIdx = existingQueue.findIndex(
        (t) =>
          (cleanTrack.queueEntryId && t.queueEntryId === cleanTrack.queueEntryId) ||
          t.id === cleanTrack.id,
      );
      if (existingIdx >= 0) {
        this.queueIndex.set(existingIdx);
        this.currentTrack.set(existingQueue[existingIdx]);
      } else {
        const entry = this.toQueueEntry(cleanTrack);
        this.queue.set([entry]);
        this.unshuffledQueue = [entry];
        this.queueIndex.set(0);
        this.currentTrack.set(entry);
      }
    }

    const active = this.currentTrack()!;
    this.saveLastTrack(active);
    this.updateMediaSessionMetadata(active);
    this.duration.set(active.durationSeconds || 0);
    this.position.set(0);

    if (!this.audio) return;

    const reqId = ++this.playRequestSeq;
    this.isLoading.set(true);
    void this.resolveAndStartPlayback(active, reqId, false);
  }

  togglePlay(): void {
    const track = this.currentTrack();
    if (!this.audio || !track) return;
    if (!this.audio.src) {
      const resumeAt = this.position();
      this.playTrack(track);
      if (resumeAt > 0) {
        this.pendingSeekSeconds = resumeAt;
      }
      return;
    }
    if (this.audio.paused) {
      this.error.set(null);
      void this.audio.play().catch((err: unknown) => {
        this.isPlaying.set(false);
        this.isLoading.set(false);
        if (err instanceof DOMException && err.name === 'AbortError') return;
        this.error.set(
          err instanceof Error ? err.message : 'Unable to play this audio track.',
        );
      });
    } else {
      this.audio.pause();
    }
  }

  pause(): void {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    } else {
      this.isPlaying.set(false);
    }
  }

  seekTo(seconds: number): void {
    const maxDur = this.duration() || this.currentTrack()?.durationSeconds || 0;
    const clamped = maxDur > 0 ? Math.min(maxDur, Math.max(0, seconds)) : Math.max(0, seconds);
    if (this.audio) {
      this.audio.currentTime = clamped;
    }
    this.position.set(clamped);
    this.updateMediaSessionPositionState();
  }

  seekRelative(deltaSec: number): void {
    this.seekTo(this.position() + deltaSec);
  }

  setRate(rate: number): void {
    const clamped = clampAudioPlaybackSpeed(rate);
    this.playbackRate.set(clamped);
    if (this.audio) {
      this.audio.playbackRate = clamped;
    }
    try {
      localStorage.setItem(KEY_PLAYBACK_RATE, String(clamped));
    } catch {
      // ignore
    }
    if (this.auth.isAuthenticated()) {
      this.userSync.enqueuePreference('audioPlaybackSpeed', clamped);
    }
    this.updateMediaSessionPositionState();
  }

  setVolume(vol: number): void {
    const clamped = Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : 1;
    this.volume.set(clamped);
    if (clamped > 0 && this.isMuted()) {
      this.isMuted.set(false);
    }
    if (this.audio) {
      this.audio.volume = clamped;
      this.audio.muted = clamped === 0 ? true : this.isMuted();
    }
    try {
      localStorage.setItem(KEY_VOLUME, String(clamped));
    } catch {
      // ignore
    }
  }

  toggleMute(): void {
    const nextMuted = !this.isMuted();
    this.isMuted.set(nextMuted);
    if (this.audio) {
      this.audio.muted = nextMuted;
    }
  }

  setRepeatMode(mode: AudioRepeatMode): void {
    this.repeatMode.set(mode);
    try {
      localStorage.setItem(KEY_REPEAT_MODE, mode);
    } catch {
      // ignore
    }
  }

  cycleRepeatMode(): AudioRepeatMode {
    const cur = this.repeatMode();
    const next: AudioRepeatMode = cur === 'off' ? 'all' : cur === 'all' ? 'one' : 'off';
    this.setRepeatMode(next);
    return next;
  }

  setShuffle(enabled: boolean): void {
    if (this.shuffleEnabled() === enabled) return;
    this.shuffleEnabled.set(enabled);
    const currentQueue = this.queue();
    if (currentQueue.length <= 1) return;

    const currentEntry = currentQueue[this.queueIndex()] ?? null;
    if (enabled) {
      this.unshuffledQueue = [...currentQueue];
      const curIdx = Math.max(0, this.queueIndex());
      const shuffled = this.shuffleAroundIndex(currentQueue, curIdx);
      this.queue.set(shuffled);
      this.queueIndex.set(0);
    } else if (this.unshuffledQueue.length > 0) {
      const currentIds = new Set(currentQueue.map((e) => e.queueEntryId));
      const restored = this.unshuffledQueue.filter((e) => currentIds.has(e.queueEntryId));
      // Append any entries added while shuffled
      const restoredIds = new Set(restored.map((e) => e.queueEntryId));
      for (const entry of currentQueue) {
        if (!restoredIds.has(entry.queueEntryId)) {
          restored.push(entry);
        }
      }
      this.queue.set(restored);
      const nextIdx = currentEntry
        ? restored.findIndex((e) => e.queueEntryId === currentEntry.queueEntryId)
        : 0;
      this.queueIndex.set(Math.max(0, nextIdx));
    }
  }

  toggleShuffle(): void {
    this.setShuffle(!this.shuffleEnabled());
  }

  setSleepTimer(mode: AudioSleepTimerMode): void {
    this.clearSleepTimerInterval();
    this.sleepTimerMode.set(mode);

    if (mode === 'off' || mode === 'endOfTrack') {
      this.sleepTimerRemainingSec.set(0);
      return;
    }

    const totalSec = SLEEP_TIMER_MINUTES[mode] * 60;
    this.sleepTimerRemainingSec.set(totalSec);
    this.sleepTimerInterval = setInterval(() => {
      const remaining = this.sleepTimerRemainingSec() - 1;
      if (remaining <= 0) {
        this.clearSleepTimerInterval();
        this.sleepTimerRemainingSec.set(0);
        this.sleepTimerMode.set('off');
        this.pause();
      } else {
        this.sleepTimerRemainingSec.set(remaining);
      }
    }, 1000);
  }

  reorderQueue(from: number, to: number): void {
    const q = [...this.queue()];
    if (
      from < 0 ||
      to < 0 ||
      from >= q.length ||
      to >= q.length ||
      from === to
    ) {
      return;
    }
    const currentEntryId = q[this.queueIndex()]?.queueEntryId;
    const [moved] = q.splice(from, 1);
    q.splice(to, 0, moved);
    this.queue.set(q);
    if (!this.shuffleEnabled()) {
      this.unshuffledQueue = [...q];
    }
    if (currentEntryId) {
      const nextIdx = q.findIndex((e) => e.queueEntryId === currentEntryId);
      if (nextIdx >= 0) {
        this.queueIndex.set(nextIdx);
      }
    }
  }

  removeFromQueue(index: number): void {
    const q = [...this.queue()];
    if (index < 0 || index >= q.length) return;
    const [removed] = q.splice(index, 1);
    this.unshuffledQueue = this.unshuffledQueue.filter(
      (e) => e.queueEntryId !== removed.queueEntryId,
    );

    const curIdx = this.queueIndex();
    if (q.length === 0) {
      this.stopAndDismiss();
      return;
    }

    this.queue.set(q);
    if (index < curIdx) {
      this.queueIndex.set(curIdx - 1);
    } else if (index === curIdx) {
      const nextIdx = Math.min(index, q.length - 1);
      this.queueIndex.set(nextIdx);
      this.playTrack(q[nextIdx]);
    }
  }

  playNext(track: AudioTrack): void {
    const entry = this.toQueueEntry(
      normalizeAudioTrack(track as unknown as Record<string, unknown>),
    );
    const q = [...this.queue()];
    if (q.length === 0) {
      this.playTrack(entry);
      return;
    }
    const insertAt = Math.min(q.length, Math.max(0, this.queueIndex() + 1));
    q.splice(insertAt, 0, entry);
    const capped = q.slice(0, MAX_AUDIO_QUEUE_SIZE);
    this.queue.set(capped);
    if (!this.shuffleEnabled()) {
      this.unshuffledQueue = [...capped];
    } else {
      this.unshuffledQueue = [...this.unshuffledQueue, entry].slice(0, MAX_AUDIO_QUEUE_SIZE);
    }
  }

  addToQueue(track: AudioTrack): void {
    const q = this.queue();
    if (q.length >= MAX_AUDIO_QUEUE_SIZE) return;
    const entry = this.toQueueEntry(
      normalizeAudioTrack(track as unknown as Record<string, unknown>),
    );
    const next = [...q, entry];
    this.queue.set(next);
    if (!this.shuffleEnabled()) {
      this.unshuffledQueue = [...next];
    } else if (this.unshuffledQueue.length < MAX_AUDIO_QUEUE_SIZE) {
      this.unshuffledQueue = [...this.unshuffledQueue, entry];
    }
  }

  next(fromEnded = false): void {
    if (fromEnded && this.sleepTimerMode() === 'endOfTrack') {
      this.setSleepTimer('off');
      this.pause();
      return;
    }

    const cur = this.currentTrack();
    if (!cur) return;

    if (fromEnded && this.repeatMode() === 'one') {
      this.seekTo(0);
      if (this.audio) {
        void this.audio.play().catch(() => {
          this.isPlaying.set(false);
        });
      }
      return;
    }

    const q = this.queue();
    if (q.length === 0) {
      this.isPlaying.set(false);
      return;
    }

    let idx = this.queueIndex();
    if (idx < 0 || idx >= q.length) {
      idx = q.findIndex((t) => t.id === cur.id);
    }

    if (idx >= 0 && idx + 1 < q.length) {
      this.queueIndex.set(idx + 1);
      this.playTrack(q[idx + 1]);
    } else if (this.repeatMode() === 'all' && q.length > 0) {
      this.queueIndex.set(0);
      this.playTrack(q[0]);
    } else {
      this.isPlaying.set(false);
      this.updateMediaSessionPlaybackState('paused');
    }
  }

  previous(): void {
    if (this.position() > 3) {
      this.seekTo(0);
      return;
    }

    const q = this.queue();
    const cur = this.currentTrack();
    if (!cur || q.length === 0) {
      this.seekTo(0);
      return;
    }

    let idx = this.queueIndex();
    if (idx < 0 || idx >= q.length) {
      idx = q.findIndex((t) => t.id === cur.id);
    }

    if (idx > 0) {
      this.queueIndex.set(idx - 1);
      this.playTrack(q[idx - 1]);
    } else if (this.repeatMode() === 'all' && q.length > 0) {
      const lastIdx = q.length - 1;
      this.queueIndex.set(lastIdx);
      this.playTrack(q[lastIdx]);
    } else {
      this.seekTo(0);
    }
  }

  stopAndDismiss(): void {
    this.playRequestSeq++;
    this.clearSleepTimerInterval();
    this.sleepTimerMode.set('off');
    this.sleepTimerRemainingSec.set(0);
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.currentTrack.set(null);
    this.queue.set([]);
    this.unshuffledQueue = [];
    this.queueIndex.set(-1);
    this.isPlaying.set(false);
    this.isLoading.set(false);
    this.position.set(0);
    this.duration.set(0);
    this.expanded.set(false);
    this.activeDrawerTab.set(null);
    this.error.set(null);
    this.streamCandidates = [];
    this.streamCandidateIndex = 0;
    this.hasRefreshedExpiredStream = false;

    try {
      localStorage.removeItem(KEY_LAST_TRACK);
      localStorage.setItem(KEY_DISMISSED, '1');
    } catch {
      // ignore
    }

    this.clearMediaSession();
  }

  markPlayed(trackId: string): void {
    if (!trackId) return;
    const next = new Set(this.playedTrackIds());
    const alreadyMarked = next.has(trackId);
    if (!alreadyMarked) {
      next.add(trackId);
      this.playedTrackIds.set(next);
      this.savePlayedTrackIds(next);
    }
    const cur = this.currentTrack();
    const dur = Math.round(
      cur?.id === trackId ? this.duration() || cur.durationSeconds || 0 : 0,
    );
    if (this.auth.isAuthenticated()) {
      this.userSync.enqueueWatchItem({
        itemType: 'audio_history',
        itemId: trackId,
        positionSeconds: dur,
        durationSeconds: dur,
        payloadJson: cur?.id === trackId ? JSON.stringify({ ...cur, isPlayed: true }) : null,
        isDeleted: false,
      });
    }
  }

  isTrackPlayed(trackId: string): boolean {
    return !!trackId && this.playedTrackIds().has(trackId);
  }

  handleKeydown(event: KeyboardEvent): boolean {
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    if (this.isEditableEventTarget(event.target)) return false;
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname.startsWith('/watch/') ||
        window.location.pathname.startsWith('/shorts'))
    ) {
      return false;
    }
    if (!this.currentTrack()) return false;

    switch (event.key) {
      case ' ':
      case 'Spacebar':
        event.preventDefault();
        this.togglePlay();
        return true;
      case 'ArrowLeft':
        event.preventDefault();
        this.seekRelative(-10);
        return true;
      case 'ArrowRight':
        event.preventDefault();
        this.seekRelative(10);
        return true;
      case 'm':
      case 'M':
        event.preventDefault();
        this.toggleMute();
        return true;
      default:
        return false;
    }
  }

  bindKeyboardShortcuts(target: EventTarget | null = typeof window !== 'undefined' ? window : null): () => void {
    if (!target) return () => {};
    const listener = (ev: Event) => {
      this.handleKeydown(ev as KeyboardEvent);
    };
    target.addEventListener('keydown', listener);
    return () => target.removeEventListener('keydown', listener);
  }

  private async resolveAndStartPlayback(
    track: AudioTrack,
    reqId: number,
    forceRefresh: boolean,
  ): Promise<void> {
    try {
      const resolution = await this.library.resolveStreamUrl(track, { forceRefresh });
      if (reqId !== this.playRequestSeq || !this.audio) return;

      const candidates = [
        resolution.streamUrl,
        ...(resolution.fallbackUrls ?? []),
      ].filter(Boolean);
      this.streamCandidates = candidates;
      this.streamCandidateIndex = 0;

      if (candidates.length === 0) {
        this.isLoading.set(false);
        this.isPlaying.set(false);
        this.error.set('No playable audio stream found.');
        return;
      }

      await this.loadAndPlayCandidate(candidates[0], reqId);
    } catch (err) {
      if (reqId !== this.playRequestSeq) return;
      this.isLoading.set(false);
      this.isPlaying.set(false);
      this.error.set(
        err instanceof Error ? err.message : 'Unable to play this audio track.',
      );
    }
  }

  private async loadAndPlayCandidate(src: string, reqId: number): Promise<void> {
    if (!this.audio || reqId !== this.playRequestSeq) return;
    if (this.audio.src !== src) {
      this.audio.src = src;
      this.audio.load();
    }
    this.audio.playbackRate = this.playbackRate();
    this.audio.volume = this.volume();
    this.audio.muted = this.isMuted();

    try {
      await this.audio.play();
    } catch (err: unknown) {
      if (reqId !== this.playRequestSeq) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      await this.handleMediaError(err);
    }
  }

  private async handleMediaError(err?: unknown): Promise<void> {
    const track = this.currentTrack();
    const reqId = this.playRequestSeq;

    // 1. Try next fallbackUrl if available
    if (this.streamCandidateIndex + 1 < this.streamCandidates.length) {
      this.streamCandidateIndex++;
      await this.loadAndPlayCandidate(
        this.streamCandidates[this.streamCandidateIndex],
        reqId,
      );
      return;
    }

    // 2. Single expiry refresh via backend resolver
    if (track && !this.hasRefreshedExpiredStream) {
      this.hasRefreshedExpiredStream = true;
      await this.resolveAndStartPlayback(track, reqId, true);
      return;
    }

    // 3. Exhausted fallbacks and single refresh
    this.isLoading.set(false);
    this.isPlaying.set(false);
    this.updateMediaSessionPlaybackState('paused');
    this.error.set(
      err instanceof Error ? err.message : 'Unable to play this audio track.',
    );
  }

  private checkAutoMarkPlayed(position: number, duration: number): void {
    const track = this.currentTrack();
    if (!track || duration <= 0) return;
    if (position / duration >= 0.95 && this.autoMarkedTrackId !== track.id) {
      this.autoMarkedTrackId = track.id;
      this.markPlayed(track.id);
    }
  }

  private buildFrozenQueue(tracks: AudioTrack[]): AudioQueueEntry[] {
    return tracks
      .slice(0, MAX_AUDIO_QUEUE_SIZE)
      .map((t) => this.toQueueEntry(normalizeAudioTrack(t as unknown as Record<string, unknown>)));
  }

  private toQueueEntry(track: AudioTrack): AudioQueueEntry {
    return {
      ...track,
      queueEntryId: `qe_${++this.queueEntrySeq}_${track.id}`,
    };
  }

  private shuffleAroundIndex(entries: AudioQueueEntry[], activeIdx: number): AudioQueueEntry[] {
    const clampedIdx = Math.min(Math.max(0, activeIdx), entries.length - 1);
    const active = entries[clampedIdx];
    const rest = entries.filter((_, i) => i !== clampedIdx);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    return [active, ...rest];
  }

  private isEditableEventTarget(target: EventTarget | null): boolean {
    if (!target || typeof target !== 'object') return false;
    const el = target as HTMLElement;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return true;
    }
    if (el.isContentEditable) return true;
    if (typeof el.getAttribute === 'function') {
      const attr = el.getAttribute('contenteditable');
      if (attr !== null && attr.toLowerCase() !== 'false') {
        return true;
      }
    }
    return false;
  }

  private registerMediaSessionHandlers(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !navigator.mediaSession) {
      return;
    }
    const ms = navigator.mediaSession;
    const safeRegister = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler,
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported action in this browser
      }
    };

    safeRegister('play', () => {
      if (!this.isPlaying()) this.togglePlay();
    });
    safeRegister('pause', () => {
      this.pause();
    });
    safeRegister('seekbackward', (details) => {
      this.seekRelative(-(details?.seekOffset ?? 10));
    });
    safeRegister('seekforward', (details) => {
      this.seekRelative(details?.seekOffset ?? 30);
    });
    safeRegister('previoustrack', () => {
      this.previous();
    });
    safeRegister('nexttrack', () => {
      this.next();
    });
    safeRegister('seekto', (details) => {
      if (typeof details?.seekTime === 'number') {
        this.seekTo(details.seekTime);
      }
    });
  }

  private updateMediaSessionMetadata(track: AudioTrack): void {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      !navigator.mediaSession ||
      typeof MediaMetadata === 'undefined'
    ) {
      return;
    }
    const artUrl = track.thumbnailUrl || track.coverUrl;
    const init: MediaMetadataInit = {
      title: track.title,
      album: track.seriesTitle || '',
      artwork: artUrl ? [{ src: artUrl }] : [],
    };
    // Intentionally zero `artist` field — never emit speaker/person-credit metadata.
    navigator.mediaSession.metadata = new MediaMetadata(init);
  }

  private updateMediaSessionPlaybackState(state: MediaSessionPlaybackState): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !navigator.mediaSession) {
      return;
    }
    navigator.mediaSession.playbackState = state;
  }

  private updateMediaSessionPositionState(): void {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      !navigator.mediaSession ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }
    const dur = this.duration();
    if (!Number.isFinite(dur) || dur <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: dur,
        playbackRate: this.playbackRate(),
        position: Math.min(dur, Math.max(0, this.position())),
      });
    } catch {
      // ignore invalid position state errors
    }
  }

  private clearMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !navigator.mediaSession) {
      return;
    }
    navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = 'none';
  }

  private clearSleepTimerInterval(): void {
    if (this.sleepTimerInterval !== null) {
      clearInterval(this.sleepTimerInterval);
      this.sleepTimerInterval = null;
    }
  }

  private pushRemotePlayback(force: boolean): void {
    if (!this.auth.isAuthenticated()) return;
    const track = this.currentTrack();
    if (!track) return;
    const pos = Math.round(this.position());
    const dur = Math.round(this.duration() || track.durationSeconds || 0);
    const now = Date.now();
    if (
      !force &&
      this.lastPushedTrackId === track.id &&
      now - this.lastPushedAt < 10000 &&
      Math.abs(pos - this.lastPushedPos) < 10
    ) {
      return;
    }
    this.lastPushedTrackId = track.id;
    this.lastPushedAt = now;
    this.lastPushedPos = pos;

    this.userSync.enqueueWatchItem({
      itemType: 'audio_playback',
      itemId: 'audio',
      positionSeconds: pos,
      durationSeconds: dur,
      payloadJson: JSON.stringify(track),
      isDeleted: false,
    });
    this.userSync.enqueueWatchItem({
      itemType: 'audio_playhead',
      itemId: track.id,
      positionSeconds: pos,
      durationSeconds: dur,
      isDeleted: false,
    });
  }

  private saveLastTrack(track: AudioTrack): void {
    try {
      localStorage.setItem(KEY_LAST_TRACK, JSON.stringify(track));
    } catch {
      // ignore
    }
  }

  private readLastTrack(): AudioTrack | null {
    try {
      const raw = localStorage.getItem(KEY_LAST_TRACK);
      return raw ? normalizeAudioTrack(JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  private isDismissedPersisted(): boolean {
    try {
      return localStorage.getItem(KEY_DISMISSED) === '1';
    } catch {
      return false;
    }
  }

  private clearDismissedFlag(): void {
    try {
      localStorage.removeItem(KEY_DISMISSED);
    } catch {
      // ignore
    }
  }

  private readPlaybackRate(): number {
    try {
      const raw = localStorage.getItem(KEY_PLAYBACK_RATE);
      return raw ? clampAudioPlaybackSpeed(Number(raw)) : 1;
    } catch {
      return 1;
    }
  }

  private readRepeatMode(): AudioRepeatMode {
    try {
      const raw = localStorage.getItem(KEY_REPEAT_MODE);
      return raw === 'all' || raw === 'one' ? raw : 'off';
    } catch {
      return 'off';
    }
  }

  private readVolume(): number {
    try {
      const raw = localStorage.getItem(KEY_VOLUME);
      const parsed = raw !== null ? Number(raw) : 1;
      return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 1;
    } catch {
      return 1;
    }
  }

  private readPlayedTrackIds(): Set<string> {
    try {
      const raw = localStorage.getItem(KEY_PLAYED_TRACKS);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
    } catch {
      return new Set();
    }
  }

  private savePlayedTrackIds(ids: Set<string>): void {
    try {
      localStorage.setItem(KEY_PLAYED_TRACKS, JSON.stringify([...ids].slice(-500)));
    } catch {
      // ignore
    }
  }
}
