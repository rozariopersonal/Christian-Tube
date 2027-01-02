import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { Video, normalizeVideo, parseDurationSeconds } from '../models/video.model';

export type WatchStatus = 'watched' | 'in_progress' | 'unwatched';

export interface WatchHistoryEntry {
  video: Video;
  progressSeconds: number;
  durationSeconds: number;
  watchedAt: number;
}

const HISTORY_STORAGE_KEY = 'ct_web_watch_history_v1';
const WATCH_LATER_STORAGE_KEY = 'ct_web_watch_later_v1';
const PLAYHEADS_STORAGE_KEY = 'ct_web_video_playheads_v1';
const COMPLETION_STORAGE_KEY = 'ct_web_video_completion_v1';
type CompletionEntry = { updatedAt: number; isDeleted: boolean };
const FAVOURITE_VIDEOS_STORAGE_KEY = 'ct_web_favourite_videos_v1';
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
  readonly favouriteIds = signal<string[]>([]);
  readonly playheads = signal<Record<string, VideoPlayheadEntry>>({});
  private readonly completion = signal<Record<string, CompletionEntry>>({});
  readonly queue = signal<Video[]>([]);
  readonly autoplay = signal<boolean>(this.readBool(AUTOPLAY_STORAGE_KEY, true));
  readonly recentSearches = signal<string[]>(this.readJson(RECENT_SEARCHES_KEY, []));

  readonly watchLaterIds = computed(() => new Set(this.watchLater().map((v) => v.id)));

  // Don't expose the previous profile's history while the cache reload effect is pending.
  private readonly historyOwner = signal<string | null>(null);
  readonly currentProfileHistory = computed(() =>
    this.historyOwner() === (this.auth.currentUser()?.id ?? null) ? this.history() : [],
  );
  readonly inProgressVideoIds = computed(() => {
    if (this.historyOwner() !== (this.auth.currentUser()?.id ?? null)) return [];
    const dates = new Map<string, number>();
    for (const entry of this.history()) dates.set(entry.video.id, entry.watchedAt);
    for (const [id, playhead] of Object.entries(this.playheads())) {
      dates.set(id, Math.max(dates.get(id) ?? 0, playhead.updatedAt));
    }
    return [...dates.keys()]
      .filter((id) => this.isInProgress(id))
      .sort((a, b) => (dates.get(b) ?? 0) - (dates.get(a) ?? 0));
  });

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
    this.historyOwner.set(this.auth.currentUser()?.id ?? null);
    this.watchLater.set(this.readUserJson(WATCH_LATER_STORAGE_KEY, []));
    this.favouriteIds.set(this.readUserJson(FAVOURITE_VIDEOS_STORAGE_KEY, []));
    this.playheads.set(this.readUserJson(PLAYHEADS_STORAGE_KEY, {}));
    this.completion.set(this.readUserJson(COMPLETION_STORAGE_KEY, {}));
    this.seedLegacyCompletions(this.history(), this.playheads());
    this.recentSearches.set(this.readUserJson(RECENT_SEARCHES_KEY, []));
    if (!this.auth.isAuthenticated()) {
      this.queue.set([]);
    }
  }

  isWatchLater(videoId: string): boolean {
    return this.watchLaterIds().has(videoId);
  }

  isFavourite(videoId: string): boolean {
    return this.favouriteIds().includes(videoId);
  }

  toggleFavourite(videoId: string): boolean {
    const exists = this.isFavourite(videoId);
    const next = exists
      ? this.favouriteIds().filter((id) => id !== videoId)
      : [videoId, ...this.favouriteIds()];
    this.favouriteIds.set(next);
    this.writeUserJson(FAVOURITE_VIDEOS_STORAGE_KEY, next);
    return !exists;
  }

  isInProgress(videoId: string): boolean {
    const metrics = this.resolveMetrics(videoId);
    return !!metrics &&
      this.progressFraction(videoId) > 0 &&
      !this.reachesCompletion(metrics.progressSeconds, metrics.durationSeconds);
  }

  toggleWatchLater(video: Video): boolean {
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

  recordHistoryVisit(video: Video): void {
    if (!video.id) return;
    const existing = this.history().find((e) => e.video.id === video.id);
    const metrics = this.resolveMetrics(video.id);
    const progressSeconds = metrics?.progressSeconds ?? existing?.progressSeconds ?? 0;
    const durationSeconds =
      metrics?.durationSeconds ||
      existing?.durationSeconds ||
      parseDurationSeconds(video.duration);
    const current = this.history().filter((e) => e.video.id !== video.id);
    const entry: WatchHistoryEntry = {
      video,
      progressSeconds,
      durationSeconds,
      watchedAt: this.userSync.nowServerAligned(),
    };
    const next = [entry, ...current].slice(0, 100);
    this.history.set(next);
    this.writeUserJson(HISTORY_STORAGE_KEY, next);
    this.userSync.enqueueWatchItem({
      itemType: 'video_history',
      itemId: video.id,
      positionSeconds: progressSeconds,
      durationSeconds,
      payloadJson: JSON.stringify(video),
      isDeleted: false,
    });
  }

  recordProgress(video: Video, progressSeconds: number, durationSeconds: number): void {
    const existing = this.history().find((e) => e.video.id === video.id);
    const inputPos = Number.isFinite(progressSeconds) ? Math.max(0, Math.floor(progressSeconds)) : 0;
    // An uninitialized player isn't an intentional reset.
    const cleanPos = inputPos === 0 ? this.resolveMetrics(video.id)?.progressSeconds ?? 0 : inputPos;
    const cleanDur =
      Number.isFinite(durationSeconds) && durationSeconds > 0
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
      durationSeconds && Number.isFinite(durationSeconds) && durationSeconds > 0
        ? Math.floor(durationSeconds)
        : existing && existing.durationSeconds > 0
          ? existing.durationSeconds
          : parsedDur > 0
            ? parsedDur
            : 1;
    this.recordProgress(video, resolvedDur, resolvedDur);
    this.setCompletion(video.id, false);
  }

  markUnwatched(videoId: string): void {
    this.removeFromHistory(videoId);
  }

  removeFromHistory(videoId: string): void {
    const next = this.history().filter((e) => e.video.id !== videoId);
    this.history.set(next);
    this.writeUserJson(HISTORY_STORAGE_KEY, next);
    this.setCompletion(videoId, true);
    this.saveVideoPosition(videoId, 0);
    this.userSync.enqueueWatchItem({
      itemType: 'video_history',
      itemId: videoId,
      isDeleted: true,
    });
  }

  clearHistory(): void {
    const ids = new Set([
      ...this.history().map((e) => e.video.id),
      ...Object.keys(this.playheads()),
      ...Object.keys(this.completion()).filter((id) => !this.completion()[id].isDeleted),
    ]);
    if (ids.size === 0) return;

    this.history.set([]);
    this.writeUserJson(HISTORY_STORAGE_KEY, []);

    const nextCompletion = { ...this.completion() };
    const completionUpdates: Array<{ id: string; updatedAt: number }> = [];
    const nextPlayheads = { ...this.playheads() };
    const playheadUpdates: Array<{ id: string; durationSeconds: number }> = [];

    for (const id of ids) {
      if (!id) continue;
      const existingCompletion = nextCompletion[id];
      if (existingCompletion?.isDeleted !== true) {
        const updatedAt = Math.max(
          this.userSync.nowServerAligned(),
          (existingCompletion?.updatedAt ?? 0) + 1,
        );
        nextCompletion[id] = { updatedAt, isDeleted: true };
        completionUpdates.push({ id, updatedAt });
      }
      const previousPlayhead = nextPlayheads[id];
      const durationSeconds = previousPlayhead?.durationSeconds ?? 0;
      nextPlayheads[id] = {
        positionSeconds: 0,
        ...(durationSeconds > 0 ? { durationSeconds } : {}),
        updatedAt: this.userSync.nowServerAligned(),
      };
      playheadUpdates.push({ id, durationSeconds });
    }

    const trimmedPlayheads = this.capPlayheads(nextPlayheads);
    this.completion.set(nextCompletion);
    this.writeUserJson(COMPLETION_STORAGE_KEY, nextCompletion);
    this.playheads.set(trimmedPlayheads);
    this.writeUserJson(PLAYHEADS_STORAGE_KEY, trimmedPlayheads);

    for (const { id, updatedAt } of completionUpdates) {
      this.userSync.enqueueWatchItem({
        itemType: 'video_completion',
        itemId: id,
        isDeleted: true,
        clientUpdatedAt: updatedAt,
      });
    }
    for (const { id, durationSeconds } of playheadUpdates) {
      this.userSync.enqueueWatchItem({
        itemType: 'video_playhead',
        itemId: id,
        positionSeconds: 0,
        durationSeconds,
        isDeleted: false,
      });
    }
    for (const id of ids) {
      if (!id) continue;
      this.userSync.enqueueWatchItem({
        itemType: 'video_history',
        itemId: id,
        isDeleted: true,
      });
    }
  }

  private reachesCompletion(position: number, duration: number): boolean {
    return position > 0 && duration > 0 &&
      (position / duration >= 0.9 || (duration >= 60 && position >= duration - 10));
  }

  private setCompletion(
    videoId: string,
    isDeleted: boolean,
    options: { evidenceAt?: number; newCompletion?: boolean } = {},
  ): void {
    const existing = this.completion()[videoId];
    if (!videoId || (!options.newCompletion && existing?.isDeleted === isDeleted)) return;
    const updatedAt = options.evidenceAt ??
      Math.max(this.userSync.nowServerAligned(), (existing?.updatedAt ?? 0) + 1);
    if ((existing?.updatedAt ?? 0) > updatedAt) return;
    this.completion.update((items) => ({ ...items, [videoId]: { updatedAt, isDeleted } }));
    this.writeUserJson(COMPLETION_STORAGE_KEY, this.completion());
    this.userSync.enqueueWatchItem({
      itemType: 'video_completion', itemId: videoId, isDeleted, clientUpdatedAt: updatedAt,
    });
  }

  private seedLegacyCompletions(
    history: WatchHistoryEntry[],
    playheads: Record<string, VideoPlayheadEntry>,
  ): void {
    const historyById = new Map(history.map((entry) => [entry.video.id, entry]));
    const ids = new Set([...historyById.keys(), ...Object.keys(playheads)]);
    for (const id of ids) {
      if (this.completion()[id]) continue;
      const entry = historyById.get(id);
      const playhead = playheads[id];
      const historyDuration = entry?.durationSeconds || parseDurationSeconds(entry?.video.duration);
      const playbackDuration = playhead?.durationSeconds || historyDuration;
      const historyEvidenceAt = this.reachesCompletion(entry?.progressSeconds ?? 0, historyDuration)
        ? entry?.watchedAt ?? 0 : 0;
      const playheadEvidenceAt = this.reachesCompletion(playhead?.positionSeconds ?? 0, playbackDuration)
        ? playhead?.updatedAt ?? 0 : 0;
      const evidenceAt = Math.max(historyEvidenceAt, playheadEvidenceAt);
      // Use the original timestamp so migration can't beat an explicit reset
      // made on another device after this watch.
      if (evidenceAt > 0) this.setCompletion(id, false, { evidenceAt });
    }
  }

  private resolveMetrics(
    videoId: string,
  ): { progressSeconds: number; durationSeconds: number } | null {
    if (this.historyOwner() !== (this.auth.currentUser()?.id ?? null)) return null;
    const entry = this.history().find((e) => e.video.id === videoId);
    const playhead = this.playheads()[videoId];
    if (!entry && !playhead) return null;
    // History updates can be newer without reflecting actual playback, e.g.
    // when an older client opens an item. A real playhead, including 0, wins.
    const completion = this.completion()[videoId];
    const positionAt = playhead?.updatedAt ?? entry?.watchedAt ?? 0;
    const superseded = completion?.isDeleted && completion.updatedAt >= positionAt;
    return {
      progressSeconds: superseded ? 0 : playhead?.positionSeconds ?? entry?.progressSeconds ?? 0,
      durationSeconds: playhead?.durationSeconds || entry?.durationSeconds ||
        parseDurationSeconds(entry?.video.duration),
    };
  }

  watchStatus(videoId: string): WatchStatus {
    if (this.isWatched(videoId)) return 'watched';
    return this.isInProgress(videoId) ? 'in_progress' : 'unwatched';
  }

  isWatched(videoId: string): boolean {
    return this.historyOwner() === (this.auth.currentUser()?.id ?? null) &&
      this.completion()[videoId]?.isDeleted === false;
  }

  progressFraction(videoId: string): number {
    const metrics = this.resolveMetrics(videoId);
    if (!metrics || metrics.durationSeconds <= 0) return 0;
    const ratio = metrics.progressSeconds / metrics.durationSeconds;
    if (ratio < 0.03) return 0;
    return Math.min(1, ratio);
  }

  resumeSeconds(videoId: string, knownDurationSeconds = 0): number {
    const metrics = this.resolveMetrics(videoId);
    if (!metrics) return 0;
    const duration = metrics.durationSeconds || knownDurationSeconds;
    return this.reachesCompletion(metrics.progressSeconds, duration) ? 0 : metrics.progressSeconds;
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
    ].slice(0, 20);
    this.recentSearches.set(next);
    this.writeUserJson(RECENT_SEARCHES_KEY, next);
    this.userSync.enqueueWatchItem({
      itemType: 'video_search',
      itemId: trimmed.toLowerCase(),
      payloadJson: JSON.stringify({ query: trimmed }),
      isDeleted: false,
    });
  }

  removeRecentSearch(query: string): void {
    const trimmed = query.trim();
    const next = this.recentSearches().filter((q) => q !== query);
    this.recentSearches.set(next);
    this.writeUserJson(RECENT_SEARCHES_KEY, next);
    if (trimmed) {
      this.userSync.enqueueWatchItem({
        itemType: 'video_search',
        itemId: trimmed.toLowerCase(),
        isDeleted: true,
      });
    }
  }

  clearRecentSearches(): void {
    for (const q of this.recentSearches()) {
      const trimmed = q.trim();
      if (trimmed) {
        this.userSync.enqueueWatchItem({
          itemType: 'video_search',
          itemId: trimmed.toLowerCase(),
          isDeleted: true,
        });
      }
    }
    this.recentSearches.set([]);
    this.writeUserJson(RECENT_SEARCHES_KEY, []);
  }

  getVideoPosition(videoId: string): number {
    return this.playheads()[videoId]?.positionSeconds ?? 0;
  }

  saveVideoPosition(videoId: string, positionSeconds: number, durationSeconds = 0): void {
    if (!videoId) return;
    if (!Number.isFinite(positionSeconds)) return;
    const cleanPos = Math.max(0, Math.round(positionSeconds));
    const previous = this.playheads()[videoId];
    const duration = (Number.isFinite(durationSeconds) && durationSeconds > 0)
      ? Math.floor(durationSeconds)
      : previous?.durationSeconds ?? 0;
    if (this.reachesCompletion(cleanPos, duration)) {
      const newCompletion = !this.reachesCompletion(previous?.positionSeconds ?? 0, duration);
      this.setCompletion(videoId, false, { newCompletion });
    }
    const next = {
      ...this.playheads(),
      [videoId]: {
        positionSeconds: cleanPos,
        ...(duration > 0 ? { durationSeconds: duration } : {}),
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
      durationSeconds: duration,
      isDeleted: false,
    });
  }

  private applyRemoteState(remote: NonNullable<ReturnType<UserSyncService['remoteState']>>): void {
    const pending = this.userSync.pendingOps();

    // 0. Recent Video Searches (respect pending ops + tombstones)
    if (Array.isArray(remote.videoSearches)) {
      const tombstones = remote.videoSearchTombstones ?? {};
      const byKey = new Map<string, { query: string; updatedAt: number }>();
      for (const item of remote.videoSearches) {
        const q = item.query?.trim();
        if (q) byKey.set(q.toLowerCase(), { query: q, updatedAt: item.updatedAt });
      }
      for (const localQ of this.recentSearches()) {
        const key = localQ.trim().toLowerCase();
        if (!key) continue;
        const op = pending[`video_search:${key}`];
        const tombTs = tombstones[key] ?? 0;
        if (op) {
          if (op.isDeleted) {
            byKey.delete(key);
          } else {
            byKey.set(key, { query: localQ, updatedAt: op.clientUpdatedAt });
          }
        } else if (!byKey.has(key) && tombTs === 0) {
          byKey.set(key, { query: localQ, updatedAt: 0 });
        }
      }
      for (const op of Object.values(pending)) {
        if (op.kind === 'watch_item' && op.itemType === 'video_search' && op.isDeleted) {
          byKey.delete(op.itemId);
        }
      }
      const nextSearches = Array.from(byKey.values())
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((e) => e.query)
        .slice(0, 20);
      this.recentSearches.set(nextSearches);
      this.writeUserJson(RECENT_SEARCHES_KEY, nextSearches);
    }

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
    let legacyRemoteHistory: WatchHistoryEntry[] = [];
    if (Array.isArray(remote.videoHistory)) {
      const tombstones = remote.videoHistoryTombstones ?? {};
      const remoteEntries: WatchHistoryEntry[] = remote.videoHistory.map((h) => ({
        video: normalizeVideo(h.video),
        progressSeconds: h.progressSeconds,
        durationSeconds: h.durationSeconds,
        watchedAt: h.watchedAt,
      }));
      legacyRemoteHistory = remoteEntries;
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

    // 3. Completed videos (distinct from the current playhead).
    const completion = { ...this.completion() };
    const merge = (id: string, entry: CompletionEntry) => {
      if (!id) return;
      const current = completion[id];
      if (!current || entry.updatedAt > current.updatedAt ||
          (entry.updatedAt === current.updatedAt && entry.isDeleted)) {
        completion[id] = entry;
      }
    };
    for (const id of remote.videoCompletedIds ?? []) {
      merge(id, { updatedAt: remote.videoCompletionTimes?.[id] ?? 0, isDeleted: false });
    }
    for (const [id, updatedAt] of Object.entries(remote.videoCompletionTombstones ?? {})) {
      merge(id, { updatedAt, isDeleted: true });
    }
    for (const op of Object.values(pending)) {
      if (op.itemType === 'video_completion') {
        merge(op.itemId, { updatedAt: op.clientUpdatedAt, isDeleted: !!op.isDeleted });
      }
    }
    this.completion.set(completion);
    this.writeUserJson(COMPLETION_STORAGE_KEY, completion);

    // 4. Video Playheads
    if (remote.videoPlayheads) {
      const mergedPh = this.mergePlayheads(this.playheads(), remote.videoPlayheads);
      this.playheads.set(mergedPh);
      this.writeUserJson(PLAYHEADS_STORAGE_KEY, mergedPh);
    }
    this.seedLegacyCompletions(legacyRemoteHistory, remote.videoPlayheads ?? {});
    this.seedLegacyCompletions(this.history(), this.playheads());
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
      } else if (!prev.durationSeconds && entry.durationSeconds) {
        merged[id] = { ...prev, durationSeconds: entry.durationSeconds };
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
