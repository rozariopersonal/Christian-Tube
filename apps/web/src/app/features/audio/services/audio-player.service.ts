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
import { UserSyncService } from '../../../core/services/user-sync.service';
import { AudioTrack } from '../models/audio.model';
import { AudioLibraryService } from './audio-library.service';

const KEY_LAST_TRACK = 'audio_last_track';
const KEY_POS_PREFIX = 'audio_pos_';
const KEY_IN_PROGRESS_SERIES = 'audio_in_progress_series_ids';
const KEY_HISTORY_IDS = 'audio_history_ids';
const MAX_HISTORY_IDS = 200;

export const PLAYBACK_RATES = [0.8, 1, 1.25, 1.5, 2] as const;
export type SleepTimerOption = number | 'end_of_track' | null;

@Injectable({ providedIn: 'root' })
export class AudioPlayerService implements OnDestroy {
  private readonly library = inject(AudioLibraryService);
  private readonly auth = inject(AuthService);
  private readonly userSync = inject(UserSyncService);
  private readonly audio =
    typeof Audio !== 'undefined' ? new Audio() : null;

  private lastPushedAt = 0;
  private lastPushedTrackId: string | null = null;
  private lastPushedPos = 0;
  private lastSavedPosAt = 0;
  private pendingSeekSeconds: number | null = null;
  private sleepInterval: ReturnType<typeof setInterval> | null = null;
  private activeUserId: string | null | undefined = undefined;

  readonly playbackRates = PLAYBACK_RATES;

  readonly currentTrack = signal<AudioTrack | null>(this.readLastTrack());
  readonly queue = signal<AudioTrack[]>([]);
  readonly isPlaying = signal<boolean>(false);
  readonly isLoading = signal<boolean>(false);
  readonly position = signal<number>(0);
  readonly duration = signal<number>(0);
  readonly playbackRate = signal<number>(1);
  readonly expanded = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  readonly inProgressSeriesIds = signal<string[]>(
    this.readStringList(KEY_IN_PROGRESS_SERIES),
  );
  readonly historyIds = signal<string[]>(this.readStringList(KEY_HISTORY_IDS));
  readonly positionsVersion = signal<number>(0);

  readonly sleepTimerMode = signal<SleepTimerOption>(null);
  readonly sleepTimerRemaining = signal<number | null>(null);
  readonly sleepTimerActive = computed(() => this.sleepTimerMode() !== null);

  readonly progressPercent = computed(() => {
    const d = this.duration();
    return d > 0 ? Math.min(100, (this.position() / d) * 100) : 0;
  });

  readonly queueCount = computed(() => this.queue().length);

  constructor() {
    const initialTrack = this.currentTrack();
    if (initialTrack) {
      const saved = this.getSavedPosition(initialTrack.id);
      if (saved > 0) {
        this.position.set(saved);
      }
      if (initialTrack.durationSeconds > 0) {
        this.duration.set(initialTrack.durationSeconds);
      }
    }

    effect(() => {
      const user = this.auth.currentUser();
      const nextUid = user?.id ?? null;
      const audioPb = this.userSync.remoteState()?.audioPlayback;
      untracked(() => {
        const isInitialBoot = this.activeUserId === undefined;
        const userChanged = !isInitialBoot && nextUid !== this.activeUserId;
        this.activeUserId = nextUid;

        if (userChanged) {
          if (this.audio && !this.audio.paused) {
            this.audio.pause();
          }
          this.isPlaying.set(false);
          this.queue.set([]);
          this.expanded.set(false);
          this.reloadFromUserCache();
        } else if (isInitialBoot && !user) {
          // Preserve guest playback restored from scoped KEY_LAST_TRACK on boot.
          return;
        }

        if (!user) {
          return;
        }
        if (!audioPb || this.isPlaying()) return;
        if (this.userSync.pendingOps()['audio_playback:audio']) return;

        let parsedTrack: AudioTrack | null = null;
        if (audioPb.payloadJson) {
          try {
            parsedTrack = JSON.parse(audioPb.payloadJson) as AudioTrack;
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
          speaker: '',
          audioUrl: '',
          durationSeconds: audioPb.durationSeconds ?? 0,
        };
        this.currentTrack.set(track);
        this.saveLastTrack(track);
        if (audioPb.positionSeconds > 0) {
          this.position.set(audioPb.positionSeconds);
          this.pendingSeekSeconds = audioPb.positionSeconds;
          this.saveTrackPosition(track.id, audioPb.positionSeconds);
        }
        if (audioPb.durationSeconds > 0) {
          this.duration.set(audioPb.durationSeconds);
        }
      });
    });

    if (this.audio) {
      this.audio.preload = 'auto';
      this.audio.addEventListener('timeupdate', () => {
        const pos = this.audio!.currentTime || 0;
        this.position.set(pos);
        const cur = this.currentTrack();
        const now = Date.now();
        if (cur && now - this.lastSavedPosAt >= 2000) {
          this.lastSavedPosAt = now;
          this.saveTrackPosition(cur.id, pos);
        }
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
      });
      this.audio.addEventListener('loadstart', () => {
        this.isLoading.set(true);
      });
      this.audio.addEventListener('waiting', () => {
        this.isLoading.set(true);
      });
      this.audio.addEventListener('canplay', () => {
        this.isLoading.set(false);
      });
      this.audio.addEventListener('playing', () => {
        this.isLoading.set(false);
      });
      this.audio.addEventListener('play', () => {
        this.error.set(null);
        this.isPlaying.set(true);
        this.pushRemotePlayback(true);
      });
      this.audio.addEventListener('pause', () => {
        this.isLoading.set(false);
        this.isPlaying.set(false);
        const cur = this.currentTrack();
        if (cur) {
          this.saveTrackPosition(cur.id, this.position());
        }
        this.pushRemotePlayback(true);
      });
      this.audio.addEventListener('ended', () => {
        this.isLoading.set(false);
        const cur = this.currentTrack();
        if (cur) {
          this.clearTrackPosition(cur.id);
        }
        if (this.sleepTimerMode() === 'end_of_track') {
          this.setSleepTimer(null);
          this.isPlaying.set(false);
          this.position.set(0);
          return;
        }
        this.next();
      });
      this.audio.addEventListener('error', () => {
        this.isLoading.set(false);
        this.isPlaying.set(false);
        this.error.set('Unable to play this audio track.');
      });
    }
  }

  ngOnDestroy(): void {
    this.clearSleepInterval();
  }

  playTrack(track: AudioTrack, queue: AudioTrack[] = [], startSeconds?: number): void {
    this.error.set(null);
    let resumeAt = 0;
    if (typeof startSeconds === 'number' && Number.isFinite(startSeconds) && startSeconds >= 0) {
      const floored = Math.floor(startSeconds);
      resumeAt =
        track.durationSeconds > 0
          ? Math.min(floored, Math.max(0, track.durationSeconds - 1))
          : floored;
    } else {
      const savedPos = this.getSavedPosition(track.id);
      const isNearEnd =
        track.durationSeconds > 0 && savedPos >= track.durationSeconds - 5;
      resumeAt = savedPos > 0 && !isNearEnd ? savedPos : 0;
    }

    this.pendingSeekSeconds = resumeAt > 0 ? resumeAt : null;
    this.currentTrack.set(track);
    this.position.set(resumeAt);
    this.duration.set(track.durationSeconds || 0);
    if (queue.length > 0) {
      this.queue.set(queue);
    }
    this.saveLastTrack(track);
    this.recordTrackStarted(track);

    if (!this.audio) return;

    const src = this.library.resolveStreamUrl(
      track.id,
      track.streamUrl || track.audioUrl,
      track.audioUrl,
    );
    if (this.audio.src !== src) {
      this.isLoading.set(true);
      this.audio.src = src;
      this.audio.load();
    } else if (resumeAt > 0) {
      this.audio.currentTime = resumeAt;
      this.pendingSeekSeconds = null;
    }
    this.audio.playbackRate = this.playbackRate();
    void this.audio.play().catch((err: unknown) => {
      this.isLoading.set(false);
      this.isPlaying.set(false);
      if (err instanceof DOMException && err.name === 'AbortError') return;
      this.error.set(
        err instanceof Error ? err.message : 'Unable to play this audio track.',
      );
    });
  }

  /** Hands off playback from the video player to a matched audio track, preserving position and display metadata. */
  handoffFromVideo(
    video: { id: string; title: string; thumbnailUrl?: string; channelTitle?: string },
    track: AudioTrack,
    currentSeconds: number,
  ): AudioTrack {
    const startSec = Number.isFinite(currentSeconds) ? Math.max(0, Math.floor(currentSeconds)) : 0;
    const enriched: AudioTrack = {
      ...track,
      title: track.title || video.title,
      thumbnailUrl: track.thumbnailUrl || track.coverUrl || video.thumbnailUrl || undefined,
      coverUrl: track.coverUrl || track.thumbnailUrl || video.thumbnailUrl || undefined,
      speaker: track.speaker || video.channelTitle || '',
      youtubeVideoId: track.youtubeVideoId || video.id,
    };
    this.playTrack(enriched, [], startSec);
    this.expanded.set(true);
    return enriched;
  }

  playNow(track: AudioTrack): void {
    const q = [...this.queue()];
    if (!q.some((t) => t.id === track.id)) {
      const cur = this.currentTrack();
      const idx = cur ? q.findIndex((t) => t.id === cur.id) : -1;
      if (idx >= 0) {
        q.splice(idx + 1, 0, track);
      } else {
        q.unshift(track);
      }
      this.queue.set(q);
    }
    this.playTrack(track, q);
  }

  playNext(track: AudioTrack): void {
    const q = this.queue().filter((t) => t.id !== track.id);
    const cur = this.currentTrack();
    if (!cur) {
      q.unshift(track);
      this.queue.set(q);
      return;
    }
    const idx = q.findIndex((t) => t.id === cur.id);
    if (idx >= 0) {
      q.splice(idx + 1, 0, track);
    } else {
      q.unshift(track);
    }
    this.queue.set(q);
  }

  addToQueue(track: AudioTrack): void {
    const q = this.queue();
    if (q.some((t) => t.id === track.id)) return;
    this.queue.set([...q, track]);
  }

  removeFromQueue(trackId: string): void {
    this.queue.set(this.queue().filter((t) => t.id !== trackId));
  }

  reorderQueue(fromIndex: number, toIndex: number): void {
    const q = [...this.queue()];
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= q.length ||
      toIndex >= q.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const [moved] = q.splice(fromIndex, 1);
    q.splice(toIndex, 0, moved);
    this.queue.set(q);
  }

  clearQueue(): void {
    this.queue.set([]);
  }

  updateQueueForSeries(seriesId: string, fullTracks: AudioTrack[]): void {
    if (!seriesId || fullTracks.length === 0) return;
    const cur = this.currentTrack();
    const existing = this.queue();
    const belongsToSeries =
      cur?.seriesId === seriesId ||
      (existing.length > 0 && existing.every((t) => t.seriesId === seriesId));
    if (!belongsToSeries) return;

    const fullIds = new Set(fullTracks.map((t) => t.id));
    const extras = existing.filter(
      (t) => t.seriesId !== seriesId && !fullIds.has(t.id),
    );
    this.queue.set([...fullTracks, ...extras]);
  }

  togglePlay(): void {
    const track = this.currentTrack();
    if (!this.audio || !track) return;
    if (!this.audio.src) {
      const resumeAt = this.position();
      this.playTrack(track, this.queue());
      if (resumeAt > 0) {
        this.pendingSeekSeconds = resumeAt;
      }
      return;
    }
    if (this.audio.paused) {
      this.error.set(null);
      void this.audio.play().catch((err: unknown) => {
        this.isPlaying.set(false);
        this.error.set(
          err instanceof Error ? err.message : 'Unable to play this audio track.',
        );
      });
    } else {
      this.audio.pause();
    }
  }

  retry(): void {
    const track = this.currentTrack();
    if (!track) return;
    const resumeAt = this.position();
    this.error.set(null);
    if (this.audio) {
      this.audio.src = '';
    }
    this.playTrack(track, this.queue());
    if (resumeAt > 0) {
      this.pendingSeekSeconds = resumeAt;
    }
  }

  pause(): void {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
    this.isPlaying.set(false);
    const cur = this.currentTrack();
    if (cur) {
      this.saveTrackPosition(cur.id, this.position());
    }
    this.pushRemotePlayback(true);
  }

  dismissMiniPlayer(): void {
    if (this.audio) {
      if (!this.audio.paused) {
        this.audio.pause();
      }
      this.audio.src = '';
    }
    this.isLoading.set(false);
    this.isPlaying.set(false);
    this.expanded.set(false);
    this.error.set(null);
    this.setSleepTimer(null);
    const cur = this.currentTrack();
    if (cur) {
      this.saveTrackPosition(cur.id, this.position());
    }
    this.currentTrack.set(null);
    this.position.set(0);
    this.duration.set(0);
    this.pendingSeekSeconds = null;
    try {
      localStorage.removeItem(this.scopedKey(KEY_LAST_TRACK));
    } catch {
      // ignore
    }
  }

  seekTo(seconds: number): void {
    const max = this.duration() || this.currentTrack()?.durationSeconds || Infinity;
    const clamped = Math.max(0, Math.min(seconds, max));
    if (this.audio) {
      this.audio.currentTime = clamped;
    }
    this.position.set(clamped);
    const cur = this.currentTrack();
    if (cur) {
      this.saveTrackPosition(cur.id, clamped);
    }
  }

  seekRelative(deltaSeconds: number): void {
    this.seekTo(this.position() + deltaSeconds);
  }

  setRate(rate: number): void {
    this.playbackRate.set(rate);
    if (this.audio) {
      this.audio.playbackRate = rate;
    }
  }

  setSleepTimer(option: SleepTimerOption): void {
    this.clearSleepInterval();
    if (option === null) {
      this.sleepTimerMode.set(null);
      this.sleepTimerRemaining.set(null);
      return;
    }
    if (option === 'end_of_track') {
      this.sleepTimerMode.set('end_of_track');
      this.sleepTimerRemaining.set(null);
      return;
    }
    if (typeof option === 'number' && option > 0) {
      const totalSeconds = Math.round(option * 60);
      this.sleepTimerMode.set(option);
      this.sleepTimerRemaining.set(totalSeconds);
      this.sleepInterval = setInterval(() => {
        const cur = this.sleepTimerRemaining();
        if (cur === null || cur <= 1) {
          this.pause();
          this.setSleepTimer(null);
          return;
        }
        this.sleepTimerRemaining.set(cur - 1);
      }, 1000);
    }
  }

  next(): void {
    const q = this.queue();
    const cur = this.currentTrack();
    if (!cur || q.length === 0) return;
    const idx = q.findIndex((t) => t.id === cur.id);
    if (idx >= 0 && idx + 1 < q.length) {
      this.playTrack(q[idx + 1], q);
    } else {
      this.isPlaying.set(false);
    }
  }

  previous(): void {
    const q = this.queue();
    const cur = this.currentTrack();
    if (!cur || q.length === 0) return;
    const idx = q.findIndex((t) => t.id === cur.id);
    if (idx > 0) {
      this.playTrack(q[idx - 1], q);
    } else {
      this.seekTo(0);
    }
  }

  getSavedPosition(trackId: string): number {
    this.positionsVersion();
    try {
      const raw = localStorage.getItem(this.scopedKey(`${KEY_POS_PREFIX}${trackId}`));
      if (!raw) return 0;
      const val = Number(raw);
      return Number.isFinite(val) && val > 0 ? val : 0;
    } catch {
      return 0;
    }
  }

  getTrackProgress(trackId: string, durationSeconds: number): number {
    if (!durationSeconds || durationSeconds <= 0) return 0;
    const cur = this.currentTrack();
    const pos =
      cur && cur.id === trackId ? this.position() : this.getSavedPosition(trackId);
    if (pos <= 0) return 0;
    return Math.min(100, (pos / durationSeconds) * 100);
  }

  getRemainingSeconds(trackId: string, durationSeconds: number): number {
    if (!durationSeconds || durationSeconds <= 0) return 0;
    const cur = this.currentTrack();
    const pos =
      cur && cur.id === trackId ? this.position() : this.getSavedPosition(trackId);
    return Math.max(0, Math.floor(durationSeconds - pos));
  }

  private clearSleepInterval(): void {
    if (this.sleepInterval !== null) {
      clearInterval(this.sleepInterval);
      this.sleepInterval = null;
    }
  }

  private recordTrackStarted(track: AudioTrack): void {
    if (track.seriesId) {
      const nextSeries = [
        track.seriesId,
        ...this.inProgressSeriesIds().filter((id) => id !== track.seriesId),
      ];
      this.inProgressSeriesIds.set(nextSeries);
      this.saveStringList(KEY_IN_PROGRESS_SERIES, nextSeries);
    }

    const nextHistory = [
      track.id,
      ...this.historyIds().filter((id) => id !== track.id),
    ].slice(0, MAX_HISTORY_IDS);
    this.historyIds.set(nextHistory);
    this.saveStringList(KEY_HISTORY_IDS, nextHistory);
  }

  private saveTrackPosition(trackId: string, seconds: number): void {
    if (!trackId) return;
    try {
      const rounded = Math.max(0, Math.floor(seconds));
      localStorage.setItem(this.scopedKey(`${KEY_POS_PREFIX}${trackId}`), String(rounded));
      this.positionsVersion.update((v) => v + 1);
    } catch {
      // ignore
    }
  }

  private clearTrackPosition(trackId: string): void {
    if (!trackId) return;
    try {
      localStorage.removeItem(this.scopedKey(`${KEY_POS_PREFIX}${trackId}`));
      this.positionsVersion.update((v) => v + 1);
    } catch {
      // ignore
    }
  }

  private pushRemotePlayback(force: boolean): void {
    if (!this.auth.isAuthenticated()) return;
    const track = this.currentTrack();
    if (!track) return;
    const pos = Math.round(this.position());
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
      durationSeconds: Math.round(this.duration() || track.durationSeconds || 0),
      payloadJson: JSON.stringify(track),
      isDeleted: false,
    });
  }

  private reloadFromUserCache(): void {
    const track = this.readLastTrack();
    this.currentTrack.set(track);
    this.position.set(track ? this.getSavedPosition(track.id) : 0);
    this.duration.set(track?.durationSeconds ?? 0);
    this.pendingSeekSeconds = null;
    this.inProgressSeriesIds.set(this.readStringList(KEY_IN_PROGRESS_SERIES));
    this.historyIds.set(this.readStringList(KEY_HISTORY_IDS));
    this.positionsVersion.update((v) => v + 1);
  }

  private scopedKey(baseKey: string): string {
    return this.userSync.userCacheKey(baseKey);
  }

  private saveLastTrack(track: AudioTrack): void {
    try {
      localStorage.setItem(this.scopedKey(KEY_LAST_TRACK), JSON.stringify(track));
    } catch {
      // ignore
    }
  }

  private readLastTrack(): AudioTrack | null {
    try {
      const raw = localStorage.getItem(this.scopedKey(KEY_LAST_TRACK));
      return raw ? (JSON.parse(raw) as AudioTrack) : null;
    } catch {
      return null;
    }
  }

  private saveStringList(key: string, values: string[]): void {
    try {
      localStorage.setItem(this.scopedKey(key), JSON.stringify(values));
    } catch {
      // ignore
    }
  }

  private readStringList(key: string): string[] {
    try {
      const raw = localStorage.getItem(this.scopedKey(key));
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed)
        ? parsed.filter((v): v is string => typeof v === 'string')
        : [];
    } catch {
      return [];
    }
  }
}
