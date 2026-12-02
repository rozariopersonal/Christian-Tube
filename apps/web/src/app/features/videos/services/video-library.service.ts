import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { Video, normalizeVideo, parseDurationSeconds } from '../models/video.model';

export type WatchStatus = 'watched' | 'in_progress' | 'unwatched';
export type LibraryMediaType = 'video' | 'audio';

export interface WatchHistoryEntry {
  video: Video;
  progressSeconds: number;
  durationSeconds: number;
  watchedAt: number;
}

export interface AudioHistoryEntry {
  trackId: string;
  title: string;
  seriesId?: string;
  seriesTitle?: string;
  coverUrl?: string;
  progressSeconds: number;
  durationSeconds: number;
  playedAt: number;
  completed?: boolean;
  track?: Record<string, unknown>;
}

const HISTORY_STORAGE_KEY = 'ct_web_watch_history_v1';
const WATCH_LATER_STORAGE_KEY = 'ct_web_watch_later_v1';
const PLAYHEADS_STORAGE_KEY = 'ct_web_video_playheads_v1';
const LIKED_VIDEOS_STORAGE_KEY = 'ct_web_liked_videos_v1';
const LIKED_AUDIO_STORAGE_KEY = 'ct_web_liked_audio_v1';
const AUDIO_LISTEN_LATER_STORAGE_KEY = 'ct_web_audio_listen_later_v1';
const AUDIO_HISTORY_STORAGE_KEY = 'ct_web_audio_history_v1';
const AUDIO_SAVED_SERIES_STORAGE_KEY = 'ct_web_audio_saved_series_v1';
const AUTOPLAY_STORAGE_KEY = 'ct_web_autoplay_v1';
const RECENT_SEARCHES_KEY = 'ct_web_recent_searches_v1';

export interface VideoPlayheadEntry {
  positionSeconds: number;
  durationSeconds?: number;
  updatedAt: number;
}

@Injectable({ providedIn: 'root' })
export class VideoLibraryService {
  private readonly auth = inject(AuthService);
  private readonly userSync = inject(UserSyncService);

  readonly history = signal<WatchHistoryEntry[]>([]);
  readonly watchLater = signal<Video[]>([]);
  readonly likedIds = signal<string[]>([]);
  readonly likedAudioIds = signal<string[]>([]);
  readonly audioListenLater = signal<Array<Record<string, unknown>>>([]);
  readonly audioHistory = signal<AudioHistoryEntry[]>([]);
  readonly savedAudioSeriesIds = signal<string[]>([]);
  readonly playheads = signal<Record<string, VideoPlayheadEntry>>({});
  readonly queue = signal<Video[]>([]);
  readonly autoplay = signal<boolean>(this.readBool(AUTOPLAY_STORAGE_KEY, true));
  readonly recentSearches = signal<string[]>(this.readJson(RECENT_SEARCHES_KEY, []));

  readonly watchLaterIds = computed(() => new Set(this.watchLater().map((v) => v.id)));
  readonly audioListenLaterIds = computed(
    () =>
      new Set(
        this.audioListenLater()
          .map((item) => String(item['id'] ?? ''))
          .filter(Boolean),
      ),
  );

  private syncedForUserId: string | null | undefined = undefined;

  constructor() {
    this.reloadFromUserCache();

    effect(() => {
      const user = this.auth.currentUser();
      const nextUid = user?.id ?? null;
      if (nextUid !== this.syncedForUserId) {
        this.syncedForUserId = nextUid;
        untracked(() => this.reloadFromUserCache());
      }
    });

    effect(() => {
      const remote = this.userSync.remoteState();
      if (!remote) return;
      untracked(() => this.applyRemoteState(remote));
    });
  }

  private reloadFromUserCache(): void {
    this.history.set(this.readUserJson(HISTORY_STORAGE_KEY, []));
    this.watchLater.set(this.readUserJson(WATCH_LATER_STORAGE_KEY, []));
    this.likedIds.set(this.readUserJson(LIKED_VIDEOS_STORAGE_KEY, []));
    this.likedAudioIds.set(this.readUserJson(LIKED_AUDIO_STORAGE_KEY, []));
    this.audioListenLater.set(this.readUserJson(AUDIO_LISTEN_LATER_STORAGE_KEY, []));
    this.audioHistory.set(this.readUserJson(AUDIO_HISTORY_STORAGE_KEY, []));
    this.savedAudioSeriesIds.set(this.readUserJson(AUDIO_SAVED_SERIES_STORAGE_KEY, []));
    this.playheads.set(this.readUserJson(PLAYHEADS_STORAGE_KEY, {}));
    this.recentSearches.set(this.readJson(RECENT_SEARCHES_KEY, []));
    if (!this.auth.isAuthenticated()) {
      this.queue.set([]);
    }
  }

  isWatchLater(videoId: string): boolean {
    return this.watchLaterIds().has(videoId);
  }

  isInWatchLater(id: string, mediaType: LibraryMediaType = 'video'): boolean {
    return mediaType === 'audio'
      ? this.audioListenLaterIds().has(id)
      : this.watchLaterIds().has(id);
  }

  isLiked(id: string, mediaType: LibraryMediaType = 'video'): boolean {
    return mediaType === 'audio'
      ? this.likedAudioIds().includes(id)
      : this.likedIds().includes(id);
  }

  toggleLike(id: string, mediaType: LibraryMediaType = 'video'): boolean {
    if (mediaType === 'audio') {
      const exists = this.isLiked(id, 'audio');
      const next = exists
        ? this.likedAudioIds().filter((existingId) => existingId !== id)
        : [id, ...this.likedAudioIds()];
      this.likedAudioIds.set(next);
      this.writeUserJson(LIKED_AUDIO_STORAGE_KEY, next);
      this.userSync.enqueueWatchItem({
        itemType: 'audio_like',
        itemId: id,
        isDeleted: exists,
      });
      return !exists;
    }
    const exists = this.isLiked(id, 'video');
    const next = exists
      ? this.likedIds().filter((existingId) => existingId !== id)
      : [id, ...this.likedIds()];
    this.likedIds.set(next);
    this.writeUserJson(LIKED_VIDEOS_STORAGE_KEY, next);
    this.userSync.enqueueWatchItem({
      itemType: 'video_like',
      itemId: id,
      isDeleted: exists,
    });
    return !exists;
  }

  isInProgress(videoId: string): boolean {
    return this.progressFraction(videoId) > 0 && !this.isWatched(videoId);
  }

  toggleWatchLater(
    item: Video | Record<string, unknown>,
    mediaType: LibraryMediaType = 'video',
  ): boolean {
    if (mediaType === 'audio') {
      const record = item as Record<string, unknown>;
      const id = String(record['id'] ?? '');
      if (!id) return false;
      const exists = this.isInWatchLater(id, 'audio');
      const next = exists
        ? this.audioListenLater().filter((entry) => String(entry['id'] ?? '') !== id)
        : [record, ...this.audioListenLater()];
      this.audioListenLater.set(next);
      this.writeUserJson(AUDIO_LISTEN_LATER_STORAGE_KEY, next);
      this.userSync.enqueueWatchItem({
        itemType: 'audio_listen_later',
        itemId: id,
        payloadJson: exists ? null : JSON.stringify(record),
        isDeleted: exists,
      });
      return !exists;
    }
    const video = item as Video;
    const exists = this.isWatchLater(video.id);
    const next = exists
      ? this.watchLater().filter((v) => v.id !== video.id)
      : [video, ...this.watchLater()];
    this.watchLater.set(next);
    this.writeUserJson(WATCH_LATER_STORAGE_KEY, next);
    this.userSync.enqueueWatchItem({
      itemType: 'watch_later',
      itemId: video.id,
      isDeleted: exists,
    });
    return !exists;
  }

  recordAudioHistory(
    input: Omit<AudioHistoryEntry, 'playedAt'> & { playedAt?: number },
  ): void {
    if (!input.trackId) return;
    const playedAt = input.playedAt ?? this.userSync.nowServerAligned();
    const entry: AudioHistoryEntry = {
      ...input,
      progressSeconds: Math.max(0, Math.floor(input.progressSeconds)),
      durationSeconds: Math.max(0, Math.floor(input.durationSeconds)),
      playedAt,
    };
    const next = [
      entry,
      ...this.audioHistory().filter((e) => e.trackId !== input.trackId),
    ].slice(0, 200);
    this.audioHistory.set(next);
    this.writeUserJson(AUDIO_HISTORY_STORAGE_KEY, next);
    this.userSync.enqueueWatchItem({
      itemType: 'audio_history',
      itemId: entry.trackId,
      positionSeconds: entry.progressSeconds,
      durationSeconds: entry.durationSeconds,
      payloadJson: JSON.stringify(
        entry.track ?? {
          id: entry.trackId,
          title: entry.title,
          seriesId: entry.seriesId,
          seriesTitle: entry.seriesTitle,
          coverUrl: entry.coverUrl,
        },
      ),
      isDeleted: false,
    });
  }

  removeFromAudioHistory(trackId: string): void {
    const next = this.audioHistory().filter((e) => e.trackId !== trackId);
    this.audioHistory.set(next);
    this.writeUserJson(AUDIO_HISTORY_STORAGE_KEY, next);
    this.userSync.enqueueWatchItem({
      itemType: 'audio_history',
      itemId: trackId,
      isDeleted: true,
    });
  }

  clearAudioHistory(): void {
    const currentIds = this.audioHistory().map((e) => e.trackId);
    this.audioHistory.set([]);
    this.writeUserJson(AUDIO_HISTORY_STORAGE_KEY, []);
    for (const id of currentIds) {
      this.userSync.enqueueWatchItem({
        itemType: 'audio_history',
        itemId: id,
        isDeleted: true,
      });
    }
  }

  isSavedAudioSeries(seriesId: string): boolean {
    return this.savedAudioSeriesIds().includes(seriesId);
  }

  toggleSavedAudioSeries(seriesId: string, snapshot?: Record<string, unknown>): boolean {
    if (!seriesId) return false;
    const exists = this.isSavedAudioSeries(seriesId);
    const next = exists
      ? this.savedAudioSeriesIds().filter((id) => id !== seriesId)
      : [seriesId, ...this.savedAudioSeriesIds()];
    this.savedAudioSeriesIds.set(next);
    this.writeUserJson(AUDIO_SAVED_SERIES_STORAGE_KEY, next);
    this.userSync.enqueueWatchItem({
      itemType: 'audio_saved_series',
      itemId: seriesId,
      payloadJson: exists ? null : JSON.stringify(snapshot ?? { id: seriesId }),
      isDeleted: exists,
    });
    return !exists;
  }

  removeFromWatchLater(videoId: string): void {
    const next = this.watchLater().filter((v) => v.id !== videoId);
    this.watchLater.set(next);
    this.writeUserJson(WATCH_LATER_STORAGE_KEY, next);
    this.userSync.enqueueWatchItem({
      itemType: 'watch_later',
      itemId: videoId,
      isDeleted: true,
    });
  }

  recordProgress(video: Video, progressSeconds: number, durationSeconds: number): void {
    const existing = this.history().find((e) => e.video.id === video.id);
    const inputPos = Math.max(0, Math.floor(progressSeconds));
    const cleanPos =
      inputPos === 0 && existing && existing.progressSeconds > 0
        ? existing.progressSeconds
        : inputPos;
    const cleanDur =
      durationSeconds > 0
        ? Math.floor(durationSeconds)
        : existing && existing.durationSeconds > 0
          ? existing.durationSeconds
          : parseDurationSeconds(video.duration);
    const current = this.history().filter((e) => e.video.id !== video.id);
    const entry: WatchHistoryEntry = {
      video,
      progressSeconds: cleanPos,
      durationSeconds: cleanDur,
      watchedAt: this.userSync.nowServerAligned(),
    };
    const next = [entry, ...current].slice(0, 100);
    this.history.set(next);
    this.writeUserJson(HISTORY_STORAGE_KEY, next);
    this.userSync.enqueueWatchItem({
      itemType: 'video_history',
      itemId: video.id,
      positionSeconds: cleanPos,
      durationSeconds: cleanDur,
      payloadJson: JSON.stringify(video),
      isDeleted: false,
    });
    this.saveVideoPosition(video.id, cleanPos, cleanDur);
  }

  markWatched(video: Video, durationSeconds?: number): void {
    const existing = this.history().find((e) => e.video.id === video.id);
    const parsedDur = parseDurationSeconds(video.duration);
    const resolvedDur =
      durationSeconds && durationSeconds > 0
        ? Math.floor(durationSeconds)
        : existing && existing.durationSeconds > 0
          ? existing.durationSeconds
          : parsedDur > 0
            ? parsedDur
            : 1;
    this.recordProgress(video, resolvedDur, resolvedDur);
  }

  markUnwatched(videoId: string): void {
    this.removeFromHistory(videoId);
  }

  removeFromHistory(videoId: string): void {
    const next = this.history().filter((e) => e.video.id !== videoId);
    this.history.set(next);
    this.writeUserJson(HISTORY_STORAGE_KEY, next);
    if (this.playheads()[videoId]) {
      const nextPh = { ...this.playheads() };
      delete nextPh[videoId];
      this.playheads.set(nextPh);
      this.writeUserJson(PLAYHEADS_STORAGE_KEY, nextPh);
    }
    this.userSync.enqueueWatchItem({
      itemType: 'video_history',
      itemId: videoId,
      isDeleted: true,
    });
  }

  clearHistory(): void {
    const currentIds = this.history().map((e) => e.video.id);
    this.history.set([]);
    this.writeUserJson(HISTORY_STORAGE_KEY, []);
    this.playheads.set({});
    this.writeUserJson(PLAYHEADS_STORAGE_KEY, {});
    for (const id of currentIds) {
      this.userSync.enqueueWatchItem({
        itemType: 'video_history',
        itemId: id,
        isDeleted: true,
      });
    }
  }

  private resolveMetrics(
    videoId: string,
  ): { progressSeconds: number; durationSeconds: number } | null {
    const entry = this.history().find((e) => e.video.id === videoId);
    if (!entry) return null;
    const durationSeconds =
      entry.durationSeconds > 0
        ? entry.durationSeconds
        : parseDurationSeconds(entry.video.duration);
    const playheadPos = this.playheads()[videoId]?.positionSeconds ?? 0;
    const progressSeconds = Math.max(entry.progressSeconds, playheadPos);
    return { progressSeconds, durationSeconds };
  }

  watchStatus(videoId: string): WatchStatus {
    const metrics = this.resolveMetrics(videoId);
    if (!metrics || metrics.durationSeconds <= 0) return 'unwatched';
    const { progressSeconds, durationSeconds } = metrics;
    const ratio = progressSeconds / durationSeconds;
    if (ratio >= 0.9 || (durationSeconds >= 60 && progressSeconds >= durationSeconds - 10)) {
      return 'watched';
    }
    if (ratio >= 0.03) {
      return 'in_progress';
    }
    return 'unwatched';
  }

  isWatched(videoId: string): boolean {
    return this.watchStatus(videoId) === 'watched';
  }

  progressFraction(videoId: string): number {
    const metrics = this.resolveMetrics(videoId);
    if (!metrics || metrics.durationSeconds <= 0) return 0;
    const ratio = metrics.progressSeconds / metrics.durationSeconds;
    if (ratio < 0.03) return 0;
    return Math.min(1, ratio);
  }

  resumeSeconds(videoId: string): number {
    const metrics = this.resolveMetrics(videoId);
    if (!metrics) return 0;
    if (this.watchStatus(videoId) === 'watched') {
      return 0;
    }
    return metrics.progressSeconds;
  }

  addToQueue(video: Video): void {
    if (this.queue().some((v) => v.id === video.id)) return;
    this.queue.set([...this.queue(), video]);
  }

  removeFromQueue(videoId: string): void {
    this.queue.set(this.queue().filter((v) => v.id !== videoId));
  }

  clearQueue(): void {
    this.queue.set([]);
  }

  consumeNextInQueue(): Video | null {
    const [next, ...rest] = this.queue();
    if (!next) return null;
    this.queue.set(rest);
    return next;
  }

  setAutoplay(enabled: boolean): void {
    this.autoplay.set(enabled);
    try {
      localStorage.setItem(AUTOPLAY_STORAGE_KEY, String(enabled));
    } catch {
      // ignore storage errors
    }
  }

  addRecentSearch(query: string): void {
    const trimmed = query.trim();
    if (!trimmed) return;
    const next = [
      trimmed,
      ...this.recentSearches().filter((q) => q.toLowerCase() !== trimmed.toLowerCase()),
    ].slice(0, 10);
    this.recentSearches.set(next);
    this.writeJson(RECENT_SEARCHES_KEY, next);
  }

  removeRecentSearch(query: string): void {
    const next = this.recentSearches().filter((q) => q !== query);
    this.recentSearches.set(next);
    this.writeJson(RECENT_SEARCHES_KEY, next);
  }

  getVideoPosition(videoId: string): number {
    return this.playheads()[videoId]?.positionSeconds ?? 0;
  }

  saveVideoPosition(videoId: string, positionSeconds: number, durationSeconds = 0): void {
    if (!videoId) return;
    const cleanPos = Math.max(0, Math.round(positionSeconds));
    const next = {
      ...this.playheads(),
      [videoId]: {
        positionSeconds: cleanPos,
        ...(durationSeconds > 0 ? { durationSeconds } : {}),
        updatedAt: this.userSync.nowServerAligned(),
      },
    };
    const trimmed = this.capPlayheads(next);
    this.playheads.set(trimmed);
    this.writeUserJson(PLAYHEADS_STORAGE_KEY, trimmed);
    this.userSync.enqueueWatchItem({
      itemType: 'video_playhead',
      itemId: videoId,
      positionSeconds: cleanPos,
      durationSeconds,
      isDeleted: false,
    });
  }

  private applyRemoteState(remote: NonNullable<ReturnType<UserSyncService['remoteState']>>): void {
    const pending = this.userSync.pendingOps();

    // 1. Watch Later (respect pending ops + tombstones)
    if (Array.isArray(remote.watchLater)) {
      const tombstones = remote.watchLaterTombstones ?? {};
      const byId = new Map<string, { video: Video; updatedAt: number }>();
      for (const item of remote.watchLater) {
        const video = normalizeVideo(item.video);
        if (video.id) byId.set(video.id, { video, updatedAt: item.updatedAt });
      }
      for (const localV of this.watchLater()) {
        const op = pending[`watch_later:${localV.id}`];
        const tombTs = tombstones[localV.id] ?? 0;
        if (op) {
          if (op.isDeleted) {
            byId.delete(localV.id);
          } else {
            byId.set(localV.id, { video: localV, updatedAt: op.clientUpdatedAt });
          }
        } else if (!byId.has(localV.id) && tombTs === 0) {
          // Local-only guest/unpushed item not yet tombstoned
          byId.set(localV.id, { video: localV, updatedAt: 0 });
        }
      }
      for (const op of Object.values(pending)) {
        if (op.kind === 'watch_item' && op.itemType === 'watch_later' && op.isDeleted) {
          byId.delete(op.itemId);
        }
      }
      const nextWl = Array.from(byId.values())
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((e) => e.video);
      this.watchLater.set(nextWl);
      this.writeUserJson(WATCH_LATER_STORAGE_KEY, nextWl);
    }

    // 2. Video History (respect pending ops + tombstones)
    if (Array.isArray(remote.videoHistory)) {
      const tombstones = remote.videoHistoryTombstones ?? {};
      const remoteEntries: WatchHistoryEntry[] = remote.videoHistory.map((h) => ({
        video: normalizeVideo(h.video),
        progressSeconds: h.progressSeconds,
        durationSeconds: h.durationSeconds,
        watchedAt: h.watchedAt,
      }));
      const localFiltered = this.history().filter((e) => {
        const op = pending[`video_history:${e.video.id}`];
        if (op?.isDeleted) return false;
        const tombTs = tombstones[e.video.id] ?? 0;
        if (tombTs > e.watchedAt && (!op || tombTs > op.clientUpdatedAt)) {
          return false;
        }
        return true;
      });
      const mergedHist = this.mergeHistory(localFiltered, remoteEntries).filter((e) => {
        const op = pending[`video_history:${e.video.id}`];
        return !op?.isDeleted;
      });
      this.history.set(mergedHist);
      this.writeUserJson(HISTORY_STORAGE_KEY, mergedHist);
    }

    // 3. Video Playheads
    if (remote.videoPlayheads) {
      const mergedPh = this.mergePlayheads(this.playheads(), remote.videoPlayheads);
      this.playheads.set(mergedPh);
      this.writeUserJson(PLAYHEADS_STORAGE_KEY, mergedPh);
    }

    // 4. Unified Likes (Video & Audio)
    if (Array.isArray(remote.likedVideos)) {
      const tombstones = remote.likedVideoTombstones ?? {};
      const ids = new Set<string>();
      for (const item of remote.likedVideos) {
        const id = String(item.video?.['id'] ?? '');
        if (id && !tombstones[id]) ids.add(id);
      }
      for (const op of Object.values(pending)) {
        if (
          op.kind === 'watch_item' &&
          (op.itemType === 'video_like' || op.itemType === 'liked_video')
        ) {
          if (op.isDeleted) ids.delete(op.itemId);
          else ids.add(op.itemId);
        }
      }
      const nextLiked = [...ids];
      this.likedIds.set(nextLiked);
      this.writeUserJson(LIKED_VIDEOS_STORAGE_KEY, nextLiked);
    }

    if (Array.isArray(remote.likedAudio)) {
      const tombstones = remote.likedAudioTombstones ?? {};
      const ids = new Set<string>();
      for (const item of remote.likedAudio) {
        const id = String(item.track?.['id'] ?? '');
        if (id && !tombstones[id]) ids.add(id);
      }
      for (const op of Object.values(pending)) {
        if (op.kind === 'watch_item' && op.itemType === 'audio_like') {
          if (op.isDeleted) ids.delete(op.itemId);
          else ids.add(op.itemId);
        }
      }
      const nextLikedAudio = [...ids];
      this.likedAudioIds.set(nextLikedAudio);
      this.writeUserJson(LIKED_AUDIO_STORAGE_KEY, nextLikedAudio);
    }

    // 5. Audio Listen Later
    if (Array.isArray(remote.audioListenLater)) {
      const tombstones = remote.audioListenLaterTombstones ?? {};
      const byId = new Map<string, { track: Record<string, unknown>; updatedAt: number }>();
      for (const item of remote.audioListenLater) {
        const id = String(item.track?.['id'] ?? '');
        if (id && !tombstones[id]) byId.set(id, { track: item.track, updatedAt: item.updatedAt });
      }
      for (const op of Object.values(pending)) {
        if (op.kind === 'watch_item' && op.itemType === 'audio_listen_later') {
          if (op.isDeleted) {
            byId.delete(op.itemId);
          } else if (!byId.has(op.itemId)) {
            byId.set(op.itemId, { track: { id: op.itemId }, updatedAt: op.clientUpdatedAt });
          }
        }
      }
      const nextAudioLl = Array.from(byId.values())
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((e) => e.track);
      this.audioListenLater.set(nextAudioLl);
      this.writeUserJson(AUDIO_LISTEN_LATER_STORAGE_KEY, nextAudioLl);
    }

    // 6. Audio History
    if (Array.isArray(remote.audioHistory)) {
      const tombstones = remote.audioHistoryTombstones ?? {};
      const clearBefore = remote.preferences?.audioHistoryClearBefore ?? 0;
      const byId = new Map<string, AudioHistoryEntry>();
      for (const h of remote.audioHistory) {
        const trackId = String(h.track?.['id'] ?? '');
        if (!trackId) continue;
        if (clearBefore > 0 && h.playedAt < clearBefore) continue;
        const tombTs = tombstones[trackId] ?? 0;
        if (tombTs > h.playedAt) continue;
        byId.set(trackId, {
          trackId,
          title: String(h.track?.['title'] ?? ''),
          seriesId: typeof h.track?.['seriesId'] === 'string' ? h.track['seriesId'] : undefined,
          seriesTitle:
            typeof h.track?.['seriesTitle'] === 'string' ? h.track['seriesTitle'] : undefined,
          coverUrl:
            typeof h.track?.['coverUrl'] === 'string'
              ? h.track['coverUrl']
              : typeof h.track?.['thumbnailUrl'] === 'string'
                ? h.track['thumbnailUrl']
                : undefined,
          progressSeconds: h.progressSeconds,
          durationSeconds: h.durationSeconds,
          playedAt: h.playedAt,
          completed: h.completed,
          track: h.track,
        });
      }
      for (const local of this.audioHistory()) {
        const op = pending[`audio_history:${local.trackId}`];
        if (op?.isDeleted) {
          byId.delete(local.trackId);
          continue;
        }
        if (clearBefore > 0 && local.playedAt < clearBefore) continue;
        const tombTs = tombstones[local.trackId] ?? 0;
        if (tombTs > local.playedAt && (!op || tombTs > op.clientUpdatedAt)) continue;
        const prev = byId.get(local.trackId);
        if (!prev || local.playedAt > prev.playedAt) {
          byId.set(local.trackId, local);
        }
      }
      for (const op of Object.values(pending)) {
        if (op.kind === 'watch_item' && op.itemType === 'audio_history' && op.isDeleted) {
          byId.delete(op.itemId);
        }
      }
      const nextAudioHist = Array.from(byId.values())
        .sort((a, b) => b.playedAt - a.playedAt)
        .slice(0, 200);
      this.audioHistory.set(nextAudioHist);
      this.writeUserJson(AUDIO_HISTORY_STORAGE_KEY, nextAudioHist);
    }

    // 7. Audio Saved Series
    if (Array.isArray(remote.audioSavedSeries)) {
      const tombstones = remote.audioSavedSeriesTombstones ?? {};
      const ids = new Set<string>();
      for (const item of remote.audioSavedSeries) {
        const id = String(item.series?.['id'] ?? '');
        if (id && !tombstones[id]) ids.add(id);
      }
      for (const op of Object.values(pending)) {
        if (op.kind === 'watch_item' && op.itemType === 'audio_saved_series') {
          if (op.isDeleted) ids.delete(op.itemId);
          else ids.add(op.itemId);
        }
      }
      const nextSaved = [...ids];
      this.savedAudioSeriesIds.set(nextSaved);
      this.writeUserJson(AUDIO_SAVED_SERIES_STORAGE_KEY, nextSaved);
    }
  }

  private mergePlayheads(
    local: Record<string, VideoPlayheadEntry>,
    remote: Record<string, VideoPlayheadEntry>,
  ): Record<string, VideoPlayheadEntry> {
    const merged: Record<string, VideoPlayheadEntry> = { ...remote };
    for (const [id, entry] of Object.entries(local)) {
      const prev = merged[id];
      if (!prev || entry.updatedAt > prev.updatedAt) {
        merged[id] = entry;
      }
    }
    return this.capPlayheads(merged);
  }

  private capPlayheads(
    map: Record<string, VideoPlayheadEntry>,
  ): Record<string, VideoPlayheadEntry> {
    const entries = Object.entries(map);
    if (entries.length <= 200) return map;
    entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    return Object.fromEntries(entries.slice(0, 200));
  }

  private mergeHistory(
    local: WatchHistoryEntry[],
    remote: WatchHistoryEntry[],
  ): WatchHistoryEntry[] {
    const map = new Map<string, WatchHistoryEntry>();
    for (const entry of [...remote, ...local]) {
      const prev = map.get(entry.video.id);
      if (!prev || entry.watchedAt > prev.watchedAt) {
        map.set(entry.video.id, entry);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.watchedAt - a.watchedAt)
      .slice(0, 100);
  }

  private readUserJson<T>(baseKey: string, fallback: T): T {
    const key = this.auth.isAuthenticated() ? this.userSync.userCacheKey(baseKey) : baseKey;
    return this.readJson(key, fallback);
  }

  private writeUserJson(baseKey: string, value: unknown): void {
    const key = this.auth.isAuthenticated() ? this.userSync.userCacheKey(baseKey) : baseKey;
    this.writeJson(key, value);
  }

  private readJson<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  private writeJson(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore storage quota errors
    }
  }

  private readBool(key: string, fallback: boolean): boolean {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : raw === 'true';
    } catch {
      return fallback;
    }
  }
}
