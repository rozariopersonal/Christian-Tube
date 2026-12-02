import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';

export type SyncWatchItemType =
  | 'watch_later'
  | 'video_history'
  | 'video_playhead'
  | 'audio_playback'
  | 'liked_video'
  | 'liked_short'
  | 'audio_history'
  | 'audio_playhead'
  | 'audio_like'
  | 'video_like'
  | 'audio_listen_later'
  | 'audio_saved_series';

export type SyncLikeItemType = 'liked_video' | 'liked_short' | 'audio_like' | 'video_like';

export type PlaylistSyncAction =
  'create' | 'update' | 'delete' | 'add_item' | 'remove_item' | 'reorder';

export interface SyncOp {
  opId: string;
  userId: string;
  kind: 'watch_item' | 'subscription' | 'preference' | 'playlist_op';
  itemType?: SyncWatchItemType;
  itemId: string;
  positionSeconds?: number;
  durationSeconds?: number;
  payloadJson?: string | null;
  isDeleted?: boolean;
  isActive?: boolean;
  prefField?: string;
  prefValue?: unknown;
  playlistId?: string;
  playlistAction?: PlaylistSyncAction;
  playlistPayload?: Record<string, unknown>;
  sequence?: number;
  clientUpdatedAt: number;
}

export interface RemoteSyncState {
  serverTime: number;
  preferences?: {
    languages?: string[];
    primaryBibleVersionId?: string;
    themeMode?: string;
    accentColor?: string;
    defaultPage?: string;
    hasCompletedOnboarding?: boolean;
    audioNavigationPlayback?: string;
    audioPlaybackSpeed?: number;
    audioHistoryClearBefore?: number;
    videoBackgroundAudioHandoff?: boolean;
    fieldTimestamps?: Record<string, number>;
  };
  subscriptions?: string[];
  subscriptionTombstones?: Record<string, number>;
  watchLater?: Array<{ video: Record<string, unknown>; updatedAt: number }>;
  watchLaterTombstones?: Record<string, number>;
  playlists?: unknown[];
  playlistTombstones?: Record<string, number>;
  videoHistory?: Array<{
    video: Record<string, unknown>;
    progressSeconds: number;
    durationSeconds: number;
    watchedAt: number;
  }>;
  videoHistoryTombstones?: Record<string, number>;
  likedVideos?: Array<{ video: Record<string, unknown>; likedAt: number }>;
  likedVideoTombstones?: Record<string, number>;
  likedShorts?: Array<{ video: Record<string, unknown>; likedAt: number }>;
  likedShortTombstones?: Record<string, number>;
  likedAudio?: Array<{ track: Record<string, unknown>; likedAt: number }>;
  likedAudioTombstones?: Record<string, number>;
  videoPlayheads?: Record<
    string,
    { positionSeconds: number; durationSeconds?: number; updatedAt: number }
  >;
  audioPlayback?: {
    trackId?: string;
    positionSeconds: number;
    durationSeconds: number;
    payloadJson?: string;
    updatedAt: number;
  } | null;
  audioHistory?: Array<{
    track: Record<string, unknown>;
    progressSeconds: number;
    durationSeconds: number;
    playedAt: number;
    completed?: boolean;
  }>;
  audioHistoryTombstones?: Record<string, number>;
  audioPlayheads?: Record<
    string,
    { positionSeconds: number; durationSeconds?: number; updatedAt: number }
  >;
  audioListenLater?: Array<{ track: Record<string, unknown>; updatedAt: number }>;
  audioListenLaterTombstones?: Record<string, number>;
  audioSavedSeries?: Array<{ series: Record<string, unknown>; updatedAt: number }>;
  audioSavedSeriesTombstones?: Record<string, number>;
}

const KEY_CLOCK_OFFSET = 'ct_web_clock_offset_v1';
const KEY_PENDING_PREFIX = 'ct_web_sync_pending_v2_';

@Injectable({ providedIn: 'root' })
export class UserSyncService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly remoteState = signal<RemoteSyncState | null>(null);
  readonly pendingOps = signal<Record<string, SyncOp>>({});
  readonly isSyncing = signal<boolean>(false);

  private clockOffsetMs = this.readClockOffset();
  private activeUserId: string | null = null;
  private authPaused = false;
  private wasExpired = false;
  private operationSequence = 0;
  private acknowledgedWrites = 0;

  get acknowledgementVersion(): number {
    return this.acknowledgedWrites;
  }
  private syncAllowed = false;
  private lastPullAt = 0;
  private inFlightSync: Promise<void> | null = null;
  private inFlightPlaylistFlush: Promise<void> | null = null;
  private playlistFlushRequested = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelayMs = 2000;

  constructor() {
    effect(() => {
      const user = this.auth.currentUser();
      const expired = this.auth.sessionExpired();
      const needsSignIn = this.auth.sessionNeedsSignIn();
      untracked(() => {
        const recovered = this.wasExpired && !expired;
        this.wasExpired = expired;

        if (user) {
          if (needsSignIn || !this.auth.canSync()) {
            if (this.activeUserId !== user.id) {
              this.activeUserId = user.id;
              this.pendingOps.set(this.readPendingMap(user.id));
              this.remoteState.set(null);
            }
            this.syncAllowed = false;
            return;
          }
          const prevUserId = this.activeUserId;
          const wasPaused = this.authPaused;
          const resumed = !this.syncAllowed;
          this.syncAllowed = true;
          this.activeUserId = user.id;
          if (!expired) {
            this.authPaused = false;
          }

          if (prevUserId !== user.id) {
            this.pendingOps.set(this.readPendingMap(user.id));
            this.remoteState.set(null);
          }
          if (prevUserId !== user.id || wasPaused || resumed || recovered) {
            void this.pullAndFlush(true);
          }
        } else if (this.activeUserId !== null) {
          this.activeUserId = null;
          this.syncAllowed = false;
          this.authPaused = false;
          this.pendingOps.set({});
          this.remoteState.set(null);
        }
      });
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        if (this.activeUserId) {
          void this.pullAndFlush(true);
        }
      });
      window.addEventListener('visibilitychange', () => {
        if (
          typeof document !== 'undefined' &&
          document.visibilityState === 'visible' &&
          this.activeUserId
        ) {
          void this.pullAndFlush(false);
        }
      });
      window.addEventListener('storage', (ev) => {
        if (this.activeUserId && ev.key === this.pendingKey(this.activeUserId)) {
          this.pendingOps.set(this.readPendingMap(this.activeUserId));
        }
      });
    }
  }

  nowServerAligned(): number {
    return Date.now() + this.clockOffsetMs;
  }

  userCacheKey(baseKey: string, userIdOverride?: string | null): string {
    const uid = userIdOverride ?? this.auth.currentUser()?.id ?? 'anon';
    return `${baseKey}_${uid}`;
  }

  enqueueSubscription(channelId: string, isActive: boolean): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId || !channelId) return;
    const key = `sub:${channelId}`;
    const op: SyncOp = {
      opId: `${key}:${Date.now()}:${this.operationSequence++}`,
      userId,
      kind: 'subscription',
      itemId: channelId,
      isActive,
      clientUpdatedAt: this.nowServerAligned(),
    };
    this.saveOp(userId, key, op);
    void this.flushOutbox();
  }

  enqueuePreference(field: string, value: unknown): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId || !field) return;
    const key = `pref:${field}`;
    const op: SyncOp = {
      opId: `${key}:${Date.now()}:${this.operationSequence++}`,
      userId,
      kind: 'preference',
      itemId: field,
      prefField: field,
      prefValue: value,
      clientUpdatedAt: this.nowServerAligned(),
    };
    this.saveOp(userId, key, op);
    void this.flushOutbox();
  }

  enqueueWatchItem(input: {
    itemType: SyncWatchItemType;
    itemId: string;
    positionSeconds?: number;
    durationSeconds?: number;
    payloadJson?: string | null;
    isDeleted?: boolean;
  }): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId || !input.itemId) return;
    const key = `${input.itemType}:${input.itemId}`;
    const op: SyncOp = {
      opId: `${key}:${Date.now()}`,
      userId,
      kind: 'watch_item',
      itemType: input.itemType,
      itemId: input.itemId,
      positionSeconds: input.positionSeconds,
      durationSeconds: input.durationSeconds,
      payloadJson: input.payloadJson,
      isDeleted: Boolean(input.isDeleted),
      clientUpdatedAt: this.nowServerAligned(),
    };
    this.saveOp(userId, key, op);
    void this.flushOutbox();
  }

  enqueuePlaylistOp(input: {
    playlistId: string;
    action: PlaylistSyncAction;
    payload?: Record<string, unknown>;
    clientUpdatedAt?: number;
  }): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId || !input.playlistId) return;
    const seq = ++this.operationSequence;
    const ts = input.clientUpdatedAt ?? this.nowServerAligned();
    const key = `playlist_op:${String(ts).padStart(15, '0')}:${String(seq).padStart(6, '0')}:${input.playlistId}:${input.action}`;
    const op: SyncOp = {
      opId: `${key}:${Date.now()}`,
      userId,
      kind: 'playlist_op',
      itemId: input.playlistId,
      playlistId: input.playlistId,
      playlistAction: input.action,
      playlistPayload: input.payload,
      sequence: seq,
      clientUpdatedAt: ts,
    };
    this.saveOp(userId, key, op);
    void this.flushOutbox();
  }

  hasPendingPlaylistOps(playlistId: string): boolean {
    if (!playlistId) return false;
    return Object.values(this.pendingOps()).some(
      (op) =>
        op.kind === 'playlist_op' && (op.playlistId === playlistId || op.itemId === playlistId),
    );
  }

  likedItems(itemType: SyncLikeItemType): Array<Record<string, unknown>> {
    const state = this.remoteState();
    const isAudio = itemType === 'audio_like';
    const isShort = itemType === 'liked_short';
    const items = isAudio
      ? state?.likedAudio
      : isShort
        ? state?.likedShorts
        : state?.likedVideos;
    const tombstones = isAudio
      ? state?.likedAudioTombstones
      : isShort
        ? state?.likedShortTombstones
        : state?.likedVideoTombstones;
    const byId = new Map<string, Record<string, unknown>>();
    for (const item of items ?? []) {
      const record = isAudio
        ? (item as { track?: Record<string, unknown> }).track
        : (item as { video?: Record<string, unknown> }).video;
      const id = record?.['id'];
      if (typeof id === 'string' && id) byId.set(id, { ...record, id });
    }
    for (const id of Object.keys(tombstones ?? {})) byId.delete(id);
    const matchingTypes = new Set<SyncWatchItemType>(
      itemType === 'liked_video' || itemType === 'video_like'
        ? ['liked_video', 'video_like']
        : [itemType],
    );
    for (const op of Object.values(this.pendingOps())) {
      if (op.kind !== 'watch_item' || !op.itemType || !matchingTypes.has(op.itemType)) continue;
      if (op.isDeleted) byId.delete(op.itemId);
      else byId.set(op.itemId, byId.get(op.itemId) ?? this.snapshotVideoForOp(op));
    }
    return [...byId.values()];
  }

  likedIds(itemType: SyncLikeItemType): Set<string> {
    return new Set(
      this.likedItems(itemType)
        .map((item) => item['id'])
        .filter((id): id is string => typeof id === 'string' && !!id),
    );
  }

  isLiked(itemType: SyncLikeItemType, itemId: string): boolean {
    return !!itemId && this.likedIds(itemType).has(itemId);
  }

  setLiked(input: {
    itemType: SyncLikeItemType;
    itemId: string;
    liked: boolean;
    payloadSnapshot?: Record<string, unknown>;
  }): boolean {
    if (!this.auth.currentUser() || !input.itemId) {
      return false;
    }
    const snapshot = input.payloadSnapshot
      ? { ...input.payloadSnapshot, id: input.itemId }
      : { id: input.itemId };
    this.remoteState.update((state) => {
      if (!state) return state;
      if (input.itemType === 'audio_like') {
        const items = (state.likedAudio ?? []).filter(
          (item) => String(item.track?.['id'] ?? '') !== input.itemId,
        );
        const tombstones = { ...(state.likedAudioTombstones ?? {}) };
        if (input.liked) {
          delete tombstones[input.itemId];
          items.unshift({ track: snapshot, likedAt: this.nowServerAligned() });
        } else {
          tombstones[input.itemId] = this.nowServerAligned();
        }
        return { ...state, likedAudio: items, likedAudioTombstones: tombstones };
      }
      const isShort = input.itemType === 'liked_short';
      const itemsKey = isShort ? 'likedShorts' : 'likedVideos';
      const tombstonesKey = isShort ? 'likedShortTombstones' : 'likedVideoTombstones';
      const items = (state[itemsKey] ?? []).filter(
        (item) => String(item.video?.['id'] ?? '') !== input.itemId,
      );
      const tombstones = { ...(state[tombstonesKey] ?? {}) };
      if (input.liked) {
        delete tombstones[input.itemId];
        items.unshift({ video: snapshot, likedAt: this.nowServerAligned() });
      } else tombstones[input.itemId] = this.nowServerAligned();
      return { ...state, [itemsKey]: items, [tombstonesKey]: tombstones };
    });
    this.enqueueWatchItem({
      itemType: input.itemType,
      itemId: input.itemId,
      payloadJson: input.payloadSnapshot ? JSON.stringify(input.payloadSnapshot) : undefined,
      isDeleted: !input.liked,
    });
    void this.pullAndFlush(true);
    return true;
  }

  async pullAndFlush(force = false): Promise<void> {
    const userId = this.auth.currentUser()?.id;
    if (!userId || !this.auth.canSync()) return;
    const now = Date.now();
    if (!force && now - this.lastPullAt < 15_000) {
      return;
    }
    if (this.inFlightSync) {
      return this.inFlightSync;
    }

    this.lastPullAt = now;
    this.inFlightSync = (async () => {
      this.isSyncing.set(true);
      try {
        await this.flushOutbox();
        if (this.authPaused) return;
        const version = this.acknowledgementVersion;
        const state = await firstValueFrom(this.api.get<RemoteSyncState>('/api/user/state'));
        if (state && typeof state.serverTime === 'number') {
          this.clockOffsetMs = state.serverTime - Date.now();
          this.writeStorage(KEY_CLOCK_OFFSET, String(this.clockOffsetMs));
        }
        if (
          this.auth.currentUser()?.id === userId &&
          version === this.acknowledgementVersion &&
          state
        ) {
          this.remoteState.set(state);
        }
        this.retryDelayMs = 2000;
      } catch (err) {
        if (this.isAuthError(err)) {
          this.authPaused = true;
          this.auth.markSessionRejected();
        }
      } finally {
        this.isSyncing.set(false);
        this.inFlightSync = null;
      }
    })();

    return this.inFlightSync;
  }

  async flushOutbox(): Promise<void> {
    const userId = this.auth.currentUser()?.id;
    if (!userId || this.authPaused || !this.auth.canSync()) return;

    const currentMap = this.readPendingMap(userId);
    const entries = Object.entries(currentMap);
    if (entries.length === 0) return;

    const watchOps: Array<[string, SyncOp]> = [];
    const prefOps: Array<[string, SyncOp]> = [];
    const subOps: Array<[string, SyncOp]> = [];
    const playlistOps: Array<[string, SyncOp]> = [];

    for (const entry of entries) {
      if (entry[1].userId !== userId) continue;
      if (entry[1].kind === 'watch_item') watchOps.push(entry);
      else if (entry[1].kind === 'preference') prefOps.push(entry);
      else if (entry[1].kind === 'subscription') subOps.push(entry);
      else if (entry[1].kind === 'playlist_op') playlistOps.push(entry);
    }

    const keysToRemove = new Set<string>();
    const acknowledgedSubscriptions: Array<[string, SyncOp]> = [];
    const acknowledgedWatchOps: SyncOp[] = [];
    let acknowledgedPreferences: RemoteSyncState['preferences'];
    let acknowledgedPreferenceWrite = false;
    let shouldRetry = false;
    let needsRemoteRefresh = false;

    // 1. Batch watch items
    if (watchOps.length > 0) {
      try {
        const res = await firstValueFrom(
          this.api.post<{
            serverTime?: number;
            results?: Array<{ opId: string; status: 'ok' | 'rejected' | 'retry' }>;
          }>('/api/user/watch-items/batch', {
            items: watchOps.map(([, op]) => ({
              opId: op.opId,
              itemType: op.itemType,
              itemId: op.itemId,
              positionSeconds: op.positionSeconds ?? 0,
              durationSeconds: op.durationSeconds ?? 0,
              payloadJson: op.payloadJson ?? null,
              isDeleted: Boolean(op.isDeleted),
              clientUpdatedAt: op.clientUpdatedAt,
            })),
          }),
        );
        const statusByOpId = new Map((res?.results || []).map((r) => [r.opId, r.status]));
        for (const [key, op] of watchOps) {
          const st = statusByOpId.get(op.opId);
          if (st === 'ok') {
            acknowledgedWatchOps.push(op);
            keysToRemove.add(key);
          } else if (st === 'rejected') {
            needsRemoteRefresh = true;
            keysToRemove.add(key);
          } else {
            shouldRetry = true;
          }
        }
      } catch (err) {
        if (this.isAuthError(err)) {
          this.authPaused = true;
          this.auth.markSessionRejected();
          return;
        }
        if (this.isPermanentClientError(err)) {
          needsRemoteRefresh = true;
          for (const [key] of watchOps) keysToRemove.add(key);
        } else {
          shouldRetry = true;
        }
      }
    }

    // 2. Coalesced preferences delta
    if (this.auth.currentUser()?.id !== userId) return;
    if (prefOps.length > 0) {
      const body: Record<string, unknown> = {};
      const fieldTimestamps: Record<string, number> = {};
      for (const [, op] of prefOps) {
        if (op.prefField) {
          body[op.prefField] = op.prefValue;
          fieldTimestamps[op.prefField] = op.clientUpdatedAt;
        }
      }
      body['fieldTimestamps'] = fieldTimestamps;

      try {
        acknowledgedPreferences = await firstValueFrom(
          this.api.patch<RemoteSyncState['preferences']>('/api/user/preferences', body),
        );
        acknowledgedPreferenceWrite = true;
        if (!acknowledgedPreferences) needsRemoteRefresh = true;
        for (const [key] of prefOps) keysToRemove.add(key);
      } catch (err) {
        if (this.isAuthError(err)) {
          this.authPaused = true;
          this.auth.markSessionRejected();
          return;
        }
        if (this.isPermanentClientError(err)) {
          needsRemoteRefresh = true;
          for (const [key] of prefOps) keysToRemove.add(key);
        } else {
          shouldRetry = true;
        }
      }
    }

    // 3. Subscriptions
    for (const [key, op] of subOps) {
      if (this.auth.currentUser()?.id !== userId) return;
      try {
        if (op.isActive) {
          await firstValueFrom(
            this.api.post(`/api/channels/${op.itemId}/subscribe`, {
              clientUpdatedAt: op.clientUpdatedAt,
            }),
          );
        } else {
          await firstValueFrom(
            this.api.delete(
              `/api/channels/${op.itemId}/subscribe?clientUpdatedAt=${op.clientUpdatedAt}`,
            ),
          );
        }
        acknowledgedSubscriptions.push([key, op]);
        keysToRemove.add(key);
      } catch (err) {
        if (this.isAuthError(err)) {
          this.authPaused = true;
          this.auth.markSessionRejected();
          return;
        }
        if (this.isPermanentClientError(err)) {
          needsRemoteRefresh = true;
          keysToRemove.add(key);
        } else {
          shouldRetry = true;
        }
      }
    }

    if (this.auth.currentUser()?.id !== userId) return;
    if (keysToRemove.size > 0) {
      const latestMap = this.readPendingMap(userId);
      const completedSubscriptions = acknowledgedSubscriptions.filter(
        ([key, op]) => latestMap[key]?.opId === op.opId,
      );
      const preferencesAreCurrent = prefOps.some(([key, op]) => latestMap[key]?.opId === op.opId);
      for (const key of keysToRemove) {
        const sentOp = currentMap[key];
        const latestOp = latestMap[key];
        if (!latestOp || (sentOp && latestOp.opId === sentOp.opId)) {
          delete latestMap[key];
        }
      }
      this.writePendingMap(userId, latestMap);
      if (
        completedSubscriptions.length > 0 ||
        acknowledgedWatchOps.length > 0 ||
        acknowledgedPreferenceWrite
      ) {
        // Bump for every acknowledged write so an in-flight GET cannot install
        // a snapshot captured before this write was applied.
        this.acknowledgedWrites++;
        this.remoteState.update((state) =>
          this.patchRemoteState({
            state,
            watchOps: acknowledgedWatchOps,
            subscriptions: completedSubscriptions.map(([, op]) => op),
            preferences:
              acknowledgedPreferenceWrite && preferencesAreCurrent
                ? (acknowledgedPreferences ?? undefined)
                : undefined,
          }),
        );
      }
    }

    if (shouldRetry) {
      this.scheduleRetry();
    }
    if (needsRemoteRefresh && !this.authPaused) {
      this.scheduleRemoteRefresh(userId);
    }

    // 4. Playlist operations (strictly sequential FIFO)
    if (playlistOps.length > 0 && !this.authPaused) {
      await this.flushPlaylistOps(userId);
    }
  }

  private async flushPlaylistOps(userId: string): Promise<void> {
    if (this.inFlightPlaylistFlush) {
      this.playlistFlushRequested = true;
      return this.inFlightPlaylistFlush;
    }

    this.inFlightPlaylistFlush = (async () => {
      do {
        this.playlistFlushRequested = false;
        if (this.authPaused || this.auth.currentUser()?.id !== userId || !this.auth.canSync()) {
          return;
        }
        const currentMap = this.readPendingMap(userId);
        const playlistOps = Object.entries(currentMap)
          .filter(([, op]) => op.userId === userId && op.kind === 'playlist_op')
          .sort(
            ([ka, a], [kb, b]) =>
              a.clientUpdatedAt - b.clientUpdatedAt ||
              (a.sequence ?? 0) - (b.sequence ?? 0) ||
              ka.localeCompare(kb),
          );
        if (playlistOps.length === 0) return;

        let shouldRetry = false;
        for (const [key, op] of playlistOps) {
          if (this.auth.currentUser()?.id !== userId) return;
          try {
            await this.sendPlaylistOp(op);
            const needsRefresh = op.playlistAction !== 'delete' && !this.hasPlaylistSnapshot(op);
            this.acknowledgePlaylistOp(userId, key, op, !needsRefresh);
            if (needsRefresh) this.scheduleRemoteRefresh(userId);
          } catch (err) {
            if (this.isAuthError(err)) {
              this.authPaused = true;
              this.auth.markSessionRejected();
              return;
            }
            if (this.isPermanentClientError(err)) {
              // Drop permanent 400/404/409/422 op so queue never deadlocks.
              // The server may have won an LWW race, so refresh from it.
              this.acknowledgePlaylistOp(userId, key, op, false);
              this.scheduleRemoteRefresh(userId);
              continue;
            }
            // Transient error (5xx, 429, network/0): stop FIFO loop and retain op + subsequent ops
            shouldRetry = true;
            break;
          }
        }

        if (shouldRetry) {
          this.scheduleRetry();
          return;
        }
      } while (this.playlistFlushRequested);
    })().finally(() => {
      this.inFlightPlaylistFlush = null;
    });

    return this.inFlightPlaylistFlush;
  }

  private async sendPlaylistOp(op: SyncOp): Promise<void> {
    const playlistId = op.playlistId ?? op.itemId;
    const payload = op.playlistPayload ?? {};
    const ts = op.clientUpdatedAt;

    switch (op.playlistAction) {
      case 'create':
        await firstValueFrom(
          this.api.post('/api/user/playlists', {
            id: playlistId,
            title: payload['title'],
            description: payload['description'] ?? null,
            clientUpdatedAt: ts,
          }),
        );
        return;
      case 'update':
        await firstValueFrom(
          this.api.patch(`/api/user/playlists/${encodeURIComponent(playlistId)}`, {
            title: payload['title'],
            description: payload['description'] ?? null,
            clientUpdatedAt: ts,
          }),
        );
        return;
      case 'delete':
        await firstValueFrom(
          this.api.delete(
            `/api/user/playlists/${encodeURIComponent(playlistId)}?clientUpdatedAt=${ts}`,
          ),
        );
        return;
      case 'add_item': {
        const body: Record<string, unknown> = {
          clientUpdatedAt: ts,
        };
        if (payload['videoId'] !== undefined) body['videoId'] = payload['videoId'];
        if (payload['mediaType'] !== undefined) body['mediaType'] = payload['mediaType'];
        if (payload['itemId'] !== undefined) body['itemId'] = payload['itemId'];
        if (payload['trackId'] !== undefined) body['trackId'] = payload['trackId'];
        await firstValueFrom(
          this.api.post(`/api/user/playlists/${encodeURIComponent(playlistId)}/items`, body),
        );
        return;
      }
      case 'remove_item': {
        const itemId = String(payload['itemId'] ?? payload['videoId'] ?? '');
        const mediaTypeQuery =
          typeof payload['mediaType'] === 'string' && payload['mediaType']
            ? `&mediaType=${encodeURIComponent(payload['mediaType'])}`
            : '';
        await firstValueFrom(
          this.api.delete(
            `/api/user/playlists/${encodeURIComponent(playlistId)}/items/${encodeURIComponent(itemId)}?clientUpdatedAt=${ts}${mediaTypeQuery}`,
          ),
        );
        return;
      }
      case 'reorder': {
        const body: Record<string, unknown> = {
          videoIds: Array.isArray(payload['videoIds']) ? payload['videoIds'] : [],
          clientUpdatedAt: ts,
        };
        if (Array.isArray(payload['items'])) {
          body['items'] = payload['items'];
        }
        await firstValueFrom(
          this.api.put(`/api/user/playlists/${encodeURIComponent(playlistId)}/items/reorder`, body),
        );
        return;
      }
    }
  }

  private acknowledgePlaylistOp(userId: string, key: string, op: SyncOp, patch = true): void {
    const latestMap = this.readPendingMap(userId);
    if (!latestMap[key] || latestMap[key].opId !== op.opId) return;
    delete latestMap[key];
    this.writePendingMap(userId, latestMap);
    if (!patch) return;
    this.acknowledgedWrites++;
    this.remoteState.update((state) => this.patchRemoteState({ state, playlistOps: [op] }));
  }

  private hasPlaylistSnapshot(op: SyncOp): boolean {
    const snapshot = op.playlistPayload?.['playlist'];
    return Boolean(snapshot && typeof snapshot === 'object');
  }

  private scheduleRemoteRefresh(userId: string): void {
    // Reject any state response started before this server-side decision, then
    // wait for an existing pull to finish before issuing a fresh request.
    this.acknowledgedWrites++;
    void (async () => {
      const inFlight = this.inFlightSync;
      if (inFlight) await inFlight;
      if (this.auth.currentUser()?.id === userId && !this.authPaused) {
        await this.pullAndFlush(true);
      }
    })();
  }

  private patchRemoteState(input: {
    state: RemoteSyncState | null;
    watchOps?: SyncOp[];
    playlistOps?: SyncOp[];
    subscriptions?: SyncOp[];
    preferences?: RemoteSyncState['preferences'];
  }): RemoteSyncState | null {
    const state = input.state;
    if (!state) return state;
    const next: RemoteSyncState = { ...state };

    const subscriptions = input.subscriptions ?? [];
    if (subscriptions.length > 0) {
      const ids = new Set(next.subscriptions ?? []);
      for (const op of subscriptions) {
        if (op.isActive) ids.add(op.itemId);
        else ids.delete(op.itemId);
      }
      next.subscriptions = [...ids];
    }
    if (input.preferences) {
      next.preferences = input.preferences;
    }

    for (const op of input.watchOps ?? []) {
      if (op.itemType === 'liked_video' || op.itemType === 'liked_short') {
        // setLiked() already patched the richer snapshot eagerly.
        continue;
      }
      const ts = op.clientUpdatedAt;
      if (op.itemType === 'watch_later' || op.itemType === 'video_history') {
        const isWatchLater = op.itemType === 'watch_later';
        const itemsKey = isWatchLater ? 'watchLater' : 'videoHistory';
        const tombstonesKey = isWatchLater ? 'watchLaterTombstones' : 'videoHistoryTombstones';
        const video = this.snapshotVideoForOp(op);
        const rows = (next[itemsKey] ?? []).filter(
          (item) => String(item.video['id'] ?? '') !== op.itemId,
        ) as any[];
        const tombstones = { ...(next[tombstonesKey] ?? {}) };
        if (op.isDeleted) {
          tombstones[op.itemId] = ts;
        } else {
          delete tombstones[op.itemId];
          rows.unshift(
            isWatchLater
              ? { video, updatedAt: ts }
              : {
                  video,
                  progressSeconds: op.positionSeconds ?? 0,
                  durationSeconds: op.durationSeconds ?? 0,
                  watchedAt: ts,
                },
          );
        }
        (next as any)[itemsKey] = rows;
        (next as any)[tombstonesKey] = tombstones;
      } else if (op.itemType === 'video_playhead') {
        next.videoPlayheads = {
          ...(next.videoPlayheads ?? {}),
          [op.itemId]: {
            positionSeconds: op.positionSeconds ?? 0,
            ...((op.durationSeconds ?? 0) > 0 ? { durationSeconds: op.durationSeconds } : {}),
            updatedAt: ts,
          },
        };
      } else if (op.itemType === 'audio_playback') {
        next.audioPlayback = {
          trackId: op.itemId === 'audio' ? undefined : op.itemId,
          positionSeconds: op.positionSeconds ?? 0,
          durationSeconds: op.durationSeconds ?? 0,
          payloadJson: op.payloadJson ?? undefined,
          updatedAt: ts,
        };
      } else if (op.itemType === 'audio_playhead') {
        next.audioPlayheads = {
          ...(next.audioPlayheads ?? {}),
          [op.itemId]: {
            positionSeconds: op.positionSeconds ?? 0,
            ...((op.durationSeconds ?? 0) > 0 ? { durationSeconds: op.durationSeconds } : {}),
            updatedAt: ts,
          },
        };
      } else if (op.itemType === 'audio_history') {
        const track = this.snapshotVideoForOp(op);
        const rows = (next.audioHistory ?? []).filter(
          (item) => String(item.track?.['id'] ?? '') !== op.itemId,
        );
        const tombstones = { ...(next.audioHistoryTombstones ?? {}) };
        if (op.isDeleted) {
          tombstones[op.itemId] = ts;
        } else {
          delete tombstones[op.itemId];
          rows.unshift({
            track,
            progressSeconds: op.positionSeconds ?? 0,
            durationSeconds: op.durationSeconds ?? 0,
            playedAt: ts,
          });
        }
        next.audioHistory = rows;
        next.audioHistoryTombstones = tombstones;
      } else if (op.itemType === 'audio_like') {
        const track = this.snapshotVideoForOp(op);
        const rows = (next.likedAudio ?? []).filter(
          (item) => String(item.track?.['id'] ?? '') !== op.itemId,
        );
        const tombstones = { ...(next.likedAudioTombstones ?? {}) };
        if (op.isDeleted) {
          tombstones[op.itemId] = ts;
        } else {
          delete tombstones[op.itemId];
          rows.unshift({ track, likedAt: ts });
        }
        next.likedAudio = rows;
        next.likedAudioTombstones = tombstones;
      } else if (op.itemType === 'video_like') {
        const video = this.snapshotVideoForOp(op);
        const rows = (next.likedVideos ?? []).filter(
          (item) => String(item.video?.['id'] ?? '') !== op.itemId,
        );
        const tombstones = { ...(next.likedVideoTombstones ?? {}) };
        if (op.isDeleted) {
          tombstones[op.itemId] = ts;
        } else {
          delete tombstones[op.itemId];
          rows.unshift({ video, likedAt: ts });
        }
        next.likedVideos = rows;
        next.likedVideoTombstones = tombstones;
      } else if (op.itemType === 'audio_listen_later') {
        const track = this.snapshotVideoForOp(op);
        const rows = (next.audioListenLater ?? []).filter(
          (item) => String(item.track?.['id'] ?? '') !== op.itemId,
        );
        const tombstones = { ...(next.audioListenLaterTombstones ?? {}) };
        if (op.isDeleted) {
          tombstones[op.itemId] = ts;
        } else {
          delete tombstones[op.itemId];
          rows.unshift({ track, updatedAt: ts });
        }
        next.audioListenLater = rows;
        next.audioListenLaterTombstones = tombstones;
      } else if (op.itemType === 'audio_saved_series') {
        const series = this.snapshotVideoForOp(op);
        const rows = (next.audioSavedSeries ?? []).filter(
          (item) => String(item.series?.['id'] ?? '') !== op.itemId,
        );
        const tombstones = { ...(next.audioSavedSeriesTombstones ?? {}) };
        if (op.isDeleted) {
          tombstones[op.itemId] = ts;
        } else {
          delete tombstones[op.itemId];
          rows.unshift({ series, updatedAt: ts });
        }
        next.audioSavedSeries = rows;
        next.audioSavedSeriesTombstones = tombstones;
      }
    }

    const playlistOps = input.playlistOps ?? [];
    if (playlistOps.length > 0) {
      const rows = [...(next.playlists ?? [])] as Record<string, unknown>[];
      const tombstones = { ...(next.playlistTombstones ?? {}) };
      for (const op of playlistOps) {
        if (op.playlistAction === 'delete') {
          const id = op.playlistId ?? op.itemId;
          for (let i = rows.length - 1; i >= 0; i--) {
            if (String(rows[i]['id'] ?? '') === id) rows.splice(i, 1);
          }
          tombstones[id] = op.clientUpdatedAt;
          continue;
        }
        const snapshot = op.playlistPayload?.['playlist'];
        if (!snapshot || typeof snapshot !== 'object') continue;
        const playlist = { ...(snapshot as Record<string, unknown>) };
        playlist['id'] ??= op.playlistId ?? op.itemId;
        for (let i = rows.length - 1; i >= 0; i--) {
          if (String(rows[i]['id'] ?? '') === playlist['id']) rows.splice(i, 1);
        }
        rows.unshift(playlist);
        delete tombstones[String(playlist['id'])];
      }
      next.playlists = rows;
      next.playlistTombstones = tombstones;
    }

    return next;
  }

  private snapshotVideoForOp(op: SyncOp): Record<string, unknown> {
    if (op.payloadJson) {
      try {
        const parsed = JSON.parse(op.payloadJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return { ...(parsed as Record<string, unknown>), id: op.itemId };
        }
      } catch {
        // fall through to id-only snapshot
      }
    }
    return { id: op.itemId };
  }

  private saveOp(userId: string, key: string, op: SyncOp): void {
    const map = this.readPendingMap(userId);
    map[key] = op;
    this.writePendingMap(userId, map);
  }

  private scheduleRetry(): void {
    if (this.retryTimer || this.authPaused) return;
    const delay = this.retryDelayMs;
    this.retryDelayMs = Math.min(this.retryDelayMs * 2, 60_000);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.flushOutbox();
    }, delay);
  }

  private isAuthError(err: unknown): boolean {
    return err instanceof HttpErrorResponse && err.status === 401;
  }

  private isPermanentClientError(err: unknown): boolean {
    if (!(err instanceof HttpErrorResponse)) return false;
    return err.status === 400 || err.status === 404 || err.status === 422;
  }

  private pendingKey(userId: string): string {
    return `${KEY_PENDING_PREFIX}${userId}`;
  }

  private readPendingMap(userId: string): Record<string, SyncOp> {
    try {
      const raw = localStorage.getItem(this.pendingKey(userId));
      const parsed = raw ? (JSON.parse(raw) as unknown) : {};
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, SyncOp>)
        : {};
    } catch {
      return {};
    }
  }

  private writePendingMap(userId: string, map: Record<string, SyncOp>): void {
    if (this.activeUserId === userId) {
      this.pendingOps.set({ ...map });
    }
    try {
      localStorage.setItem(this.pendingKey(userId), JSON.stringify(map));
    } catch {
      // ignore storage quota errors
    }
  }

  private readClockOffset(): number {
    try {
      const raw = localStorage.getItem(KEY_CLOCK_OFFSET);
      const n = raw ? Number(raw) : 0;
      return Number.isFinite(n) ? n : 0;
    } catch {
      return 0;
    }
  }

  private writeStorage(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // ignore
    }
  }
}
