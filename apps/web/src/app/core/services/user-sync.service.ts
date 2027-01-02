import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, OnDestroy, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';
import { WebAnalyticsService } from '../analytics/web-analytics.service';

export type SyncWatchItemType =
  | 'watch_later'
  | 'video_history'
  | 'video_playhead'
  | 'video_completion'
  | 'audio_playback'
  | 'favourite_video'
  | 'favourite_short'
  | 'video_search';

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
  favouriteVideos?: Array<{ video: Record<string, unknown>; favouriteAt: number }>;
  favouriteVideoTombstones?: Record<string, number>;
  favouriteShorts?: Array<{ video: Record<string, unknown>; favouriteAt: number }>;
  favouriteShortTombstones?: Record<string, number>;
  videoPlayheads?: Record<
    string,
    { positionSeconds: number; durationSeconds?: number; updatedAt: number }
  >;
  videoCompletedIds?: string[];
  videoCompletionTimes?: Record<string, number>;
  videoCompletionTombstones?: Record<string, number>;
  videoSearches?: Array<{ query: string; updatedAt: number }>;
  videoSearchTombstones?: Record<string, number>;
  audioPlayback?: {
    trackId?: string;
    positionSeconds: number;
    durationSeconds: number;
    payloadJson?: string;
    updatedAt: number;
  } | null;
}

const KEY_CLOCK_OFFSET = 'ct_web_clock_offset_v1';
const KEY_PENDING_PREFIX = 'ct_web_sync_pending_v2_';
export const DEFERRED_SYNC_INTERVAL_MS = 60 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class UserSyncService implements OnDestroy {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly analytics = inject(WebAnalyticsService, { optional: true });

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
  private lastSuccessfulPullAt = 0;
  private inFlightSync: Promise<void> | null = null;
  private inFlightPlaylistFlush: Promise<void> | null = null;
  private playlistFlushRequested = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelayMs = 2000;
  private deferredTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDeferred = false;
  private backgroundFlush: Promise<void> | null = null;
  private readonly unregisterSignOut: (() => void) | undefined;

  private readonly onOnline = () => {
    if (this.activeUserId) {
      void this.flushOutbox(true);
      void this.pullAndFlush(true);
    }
  };
  private readonly onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      this.flushOnBackground();
    } else if (document.visibilityState === 'visible' && this.activeUserId) {
      if (Date.now() - this.lastSuccessfulPullAt >= 5 * 60_000) {
        void this.pullAndFlush(false);
      } else {
        void this.flushOutbox();
      }
    }
  };
  private readonly onPageHide = () => this.flushOnBackground();
  private readonly onStorage = (ev: StorageEvent) => {
    if (this.activeUserId && ev.key === this.pendingKey(this.activeUserId)) {
      this.pendingOps.set(this.readPendingMap(this.activeUserId));
    }
  };

  constructor() {
    this.analytics?.setPreferenceSync?.(async () => {
      if (Object.values(this.pendingOps()).some(op => op.kind === 'preference')) {
        await this.flushOutbox(true);
      }
    });
    this.unregisterSignOut = this.auth.registerSignOutCleanup?.(() => {
      void this.flushOutbox(true, true);
    });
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
            this.lastSuccessfulPullAt = 0;
            this.lastPullAt = 0;
            this.clearDeferredTimer();
            this.pendingOps.set(this.readPendingMap(user.id));
            this.remoteState.set(null);
          }
          if (prevUserId !== user.id || wasPaused || resumed || recovered) {
            void this.flushOutbox(true);
            void this.pullAndFlush(true);
          }
        } else if (this.activeUserId !== null) {
          this.activeUserId = null;
          this.lastSuccessfulPullAt = 0;
          this.lastPullAt = 0;
          this.syncAllowed = false;
          this.authPaused = false;
          this.clearDeferredTimer();
          this.pendingOps.set({});
          this.remoteState.set(null);
        }
      });
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onOnline);
      window.addEventListener('pagehide', this.onPageHide);
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      window.addEventListener('storage', this.onStorage);
    }
  }

  ngOnDestroy(): void {
    this.unregisterSignOut?.();
    this.clearDeferredTimer();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onOnline);
      window.removeEventListener('pagehide', this.onPageHide);
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      window.removeEventListener('storage', this.onStorage);
    }
  }

  private flushOnBackground(): void {
    if (this.backgroundFlush || !this.activeUserId) return;
    this.backgroundFlush = this.flushOutbox(true, true).finally(() => {
      this.backgroundFlush = null;
    });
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
    this.scheduleDeferredFlush();
  }

  enqueueWatchItem(input: {
    itemType: SyncWatchItemType;
    itemId: string;
    positionSeconds?: number;
    durationSeconds?: number;
    payloadJson?: string | null;
    isDeleted?: boolean;
    clientUpdatedAt?: number;
  }): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId || !input.itemId) return;
    const key = `${input.itemType}:${input.itemId}`;
    const op: SyncOp = {
      opId: `${key}:${Date.now()}:${this.operationSequence++}`,
      userId,
      kind: 'watch_item',
      itemType: input.itemType,
      itemId: input.itemId,
      positionSeconds: input.positionSeconds,
      durationSeconds: input.durationSeconds,
      payloadJson: input.payloadJson,
      isDeleted: Boolean(input.isDeleted),
      clientUpdatedAt: input.clientUpdatedAt ?? this.nowServerAligned(),
    };
    this.saveOp(userId, key, op);
    if (this.isDeferred(op)) this.scheduleDeferredFlush();
    else void this.flushOutbox();
  }

  private isDeferred(op: SyncOp): boolean {
    return op.kind === 'preference' || (
      op.kind === 'watch_item' && !op.isDeleted &&
      (op.itemType === 'video_playhead' || op.itemType === 'video_history' ||
        op.itemType === 'audio_playback')
    );
  }

  private clearDeferredTimer(): void {
    if (this.deferredTimer !== null) clearTimeout(this.deferredTimer);
    this.deferredTimer = null;
  }

  private scheduleDeferredFlush(): void {
    if (this.deferredTimer !== null) return;
    this.deferredTimer = setTimeout(() => {
      this.deferredTimer = null;
      void this.flushOutbox(true);
    }, DEFERRED_SYNC_INTERVAL_MS);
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

  favouriteItems(itemType: 'favourite_video' | 'favourite_short'): Array<Record<string, unknown>> {
    const state = this.remoteState();
    const items = itemType === 'favourite_video' ? state?.favouriteVideos : state?.favouriteShorts;
    const tombstones =
      itemType === 'favourite_video'
        ? state?.favouriteVideoTombstones
        : state?.favouriteShortTombstones;
    const byId = new Map<string, Record<string, unknown>>();
    for (const item of items ?? []) {
      const id = item?.video?.['id'];
      if (typeof id === 'string' && id) byId.set(id, { ...item.video, id });
    }
    for (const id of Object.keys(tombstones ?? {})) byId.delete(id);
    for (const op of Object.values(this.pendingOps())) {
      if (op.kind !== 'watch_item' || op.itemType !== itemType) continue;
      if (op.isDeleted) byId.delete(op.itemId);
      else byId.set(op.itemId, byId.get(op.itemId) ?? this.snapshotVideoForOp(op));
    }
    return [...byId.values()];
  }

  favouriteIds(itemType: 'favourite_video' | 'favourite_short'): Set<string> {
    return new Set(
      this.favouriteItems(itemType)
        .map((item) => item['id'])
        .filter((id): id is string => typeof id === 'string' && !!id),
    );
  }

  isFavourite(itemType: 'favourite_video' | 'favourite_short', itemId: string): boolean {
    return !!itemId && this.favouriteIds(itemType).has(itemId);
  }

  setFavourite(input: {
    itemType: 'favourite_video' | 'favourite_short';
    itemId: string;
    favourite: boolean;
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
      const isVideo = input.itemType === 'favourite_video';
      const itemsKey = isVideo ? 'favouriteVideos' : 'favouriteShorts';
      const tombstonesKey = isVideo ? 'favouriteVideoTombstones' : 'favouriteShortTombstones';
      const items = (state[itemsKey] ?? []).filter(
        (item) => String(item.video?.['id'] ?? '') !== input.itemId,
      );
      const tombstones = { ...(state[tombstonesKey] ?? {}) };
      if (input.favourite) {
        delete tombstones[input.itemId];
        items.unshift({ video: snapshot, favouriteAt: this.nowServerAligned() });
      } else tombstones[input.itemId] = this.nowServerAligned();
      return { ...state, [itemsKey]: items, [tombstonesKey]: tombstones };
    });
    this.enqueueWatchItem({
      itemType: input.itemType,
      itemId: input.itemId,
      payloadJson: input.payloadSnapshot ? JSON.stringify(input.payloadSnapshot) : undefined,
      isDeleted: !input.favourite,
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
          this.lastSuccessfulPullAt = Date.now();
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

  private async patchPreferences(
    body: Record<string, unknown>, keepalive = false,
  ): Promise<RemoteSyncState['preferences']> {
    const batch = this.analytics?.reserveForPreferenceSync?.() ?? null;
    let accepted = false;
    try {
      const response = await firstValueFrom(this.api.patch<
        NonNullable<RemoteSyncState['preferences']> & { analyticsAccepted?: number }
      >('/api/user/preferences', batch ? { ...body, analytics: batch.payload } : body, keepalive));
      accepted = !!batch && response?.analyticsAccepted === batch.events.length;
      if (!response) return undefined;
      const { analyticsAccepted: _acknowledgement, ...preferences } = response;
      return preferences;
    } finally {
      if (batch) this.analytics?.finishPreferenceSync?.(batch, accepted);
    }
  }

  async flushOutbox(includeDeferred = false, keepalive = false): Promise<void> {
    const userId = this.auth.currentUser()?.id;
    if (!userId || this.authPaused || !this.auth.canSync()) return;
    if (includeDeferred) this.clearDeferredTimer();

    const currentMap = this.readPendingMap(userId);
    const entries = Object.entries(currentMap);
    if (entries.length === 0) return;

    const watchOps: Array<[string, SyncOp]> = [];
    const prefOps: Array<[string, SyncOp]> = [];
    const subOps: Array<[string, SyncOp]> = [];
    const playlistOps: Array<[string, SyncOp]> = [];

    for (const entry of entries) {
      if (entry[1].userId !== userId) continue;
      if (!includeDeferred && this.isDeferred(entry[1])) continue;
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

    const preferenceBody: Record<string, unknown> = {};
    const fieldTimestamps: Record<string, number> = {};
    for (const [, op] of prefOps) {
      if (op.prefField) {
        preferenceBody[op.prefField] = op.prefValue;
        fieldTimestamps[op.prefField] = op.clientUpdatedAt;
      }
    }
    preferenceBody['fieldTimestamps'] = fieldTimestamps;
    // Start both requests before the browser can suspend the page.
    const backgroundPreferences = keepalive && prefOps.length > 0
      ? this.patchPreferences(preferenceBody, true)
      : null;
    if (backgroundPreferences) void backgroundPreferences.catch(() => undefined);

    // 1. Batch watch items
    for (const batch of this.watchBatches(watchOps)) {
      if (this.auth.currentUser()?.id !== userId) return;
      try {
        const res = await firstValueFrom(
          this.api.post<{
            serverTime?: number;
            results?: Array<{ opId: string; status: 'ok' | 'rejected' | 'retry' }>;
          }>('/api/user/watch-items/batch', {
            items: batch.map(([, op]) => this.watchItemPayload(op)),
          }, keepalive),
        );
        const statusByOpId = new Map((res?.results || []).map((r) => [r.opId, r.status]));
        for (const [key, op] of batch) {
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
          for (const [key] of batch) keysToRemove.add(key);
        } else {
          shouldRetry = true;
        }
      }
    }

    // 2. Coalesced preferences delta
    if (this.auth.currentUser()?.id !== userId) return;
    if (prefOps.length > 0) {
      try {
        acknowledgedPreferences = await (backgroundPreferences ?? this.patchPreferences(preferenceBody));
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
      this.scheduleRetry(includeDeferred);
    }
    if (needsRemoteRefresh && !this.authPaused) {
      this.scheduleRemoteRefresh(userId);
    }

    // 4. Playlist operations (strictly sequential FIFO)
    if (playlistOps.length > 0 && !this.authPaused) {
      await this.flushPlaylistOps(userId);
    }
  }

  private watchItemPayload(op: SyncOp) {
    return {
      opId: op.opId,
      itemType: op.itemType,
      itemId: op.itemId,
      positionSeconds: op.positionSeconds ?? 0,
      durationSeconds: op.durationSeconds ?? 0,
      payloadJson: op.payloadJson ?? null,
      isDeleted: Boolean(op.isDeleted),
      clientUpdatedAt: op.clientUpdatedAt,
    };
  }

  private *watchBatches(entries: Array<[string, SyncOp]>): Generator<Array<[string, SyncOp]>> {
    const encoder = new TextEncoder();
    let batch: Array<[string, SyncOp]> = [];
    let bytes = 16;
    for (const entry of entries) {
      const size = encoder.encode(JSON.stringify(this.watchItemPayload(entry[1]))).length + 1;
      if (batch.length && (batch.length === 100 || bytes + size > 48 * 1024)) {
        yield batch;
        batch = [];
        bytes = 16;
      }
      batch.push(entry);
      bytes += size;
    }
    if (batch.length) yield batch;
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
      case 'add_item':
        await firstValueFrom(
          this.api.post(`/api/user/playlists/${encodeURIComponent(playlistId)}/items`, {
            videoId: payload['videoId'],
            clientUpdatedAt: ts,
          }),
        );
        return;
      case 'remove_item': {
        const videoId = String(payload['videoId'] ?? '');
        await firstValueFrom(
          this.api.delete(
            `/api/user/playlists/${encodeURIComponent(playlistId)}/items/${encodeURIComponent(videoId)}?clientUpdatedAt=${ts}`,
          ),
        );
        return;
      }
      case 'reorder':
        await firstValueFrom(
          this.api.put(`/api/user/playlists/${encodeURIComponent(playlistId)}/items/reorder`, {
            videoIds: Array.isArray(payload['videoIds']) ? payload['videoIds'] : [],
            clientUpdatedAt: ts,
          }),
        );
        return;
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
      if (op.itemType === 'favourite_video' || op.itemType === 'favourite_short') {
        // setFavourite() already patched the richer snapshot eagerly.
        continue;
      }
      const ts = op.clientUpdatedAt;
      if (op.itemType === 'watch_later') {
        const video = this.snapshotVideoForOp(op);
        const rows = (next.watchLater ?? []).filter(
          (item) => String(item.video['id'] ?? '') !== op.itemId,
        );
        const tombstones = { ...(next.watchLaterTombstones ?? {}) };
        if (op.isDeleted) {
          tombstones[op.itemId] = ts;
        } else {
          delete tombstones[op.itemId];
          rows.unshift({ video, updatedAt: ts });
        }
        next.watchLater = rows;
        next.watchLaterTombstones = tombstones;
      } else if (op.itemType === 'video_history') {
        const video = this.snapshotVideoForOp(op);
        const rows = (next.videoHistory ?? []).filter(
          (item) => String(item.video['id'] ?? '') !== op.itemId,
        );
        const tombstones = { ...(next.videoHistoryTombstones ?? {}) };
        if (op.isDeleted) {
          tombstones[op.itemId] = ts;
        } else {
          delete tombstones[op.itemId];
          rows.unshift({
            video,
            progressSeconds: op.positionSeconds ?? 0,
            durationSeconds: op.durationSeconds ?? 0,
            watchedAt: ts,
          });
        }
        next.videoHistory = rows;
        next.videoHistoryTombstones = tombstones;
      } else if (op.itemType === 'video_playhead') {
        next.videoPlayheads = {
          ...(next.videoPlayheads ?? {}),
          [op.itemId]: {
            positionSeconds: op.positionSeconds ?? 0,
            ...((op.durationSeconds ?? 0) > 0 ? { durationSeconds: op.durationSeconds } : {}),
            updatedAt: ts,
          },
        };
      } else if (op.itemType === 'video_completion') {
        const ids = new Set(next.videoCompletedIds ?? []);
        const completedAt = { ...(next.videoCompletionTimes ?? {}) };
        const tombstones = { ...(next.videoCompletionTombstones ?? {}) };
        const existingTime = Math.max(completedAt[op.itemId] ?? 0, tombstones[op.itemId] ?? 0);
        if (ts >= existingTime) {
          if (op.isDeleted) {
            ids.delete(op.itemId);
            delete completedAt[op.itemId];
            tombstones[op.itemId] = ts;
          } else {
            ids.add(op.itemId);
            delete tombstones[op.itemId];
            completedAt[op.itemId] = ts;
          }
          next.videoCompletedIds = [...ids];
          next.videoCompletionTimes = completedAt;
          next.videoCompletionTombstones = tombstones;
        }
      } else if (op.itemType === 'audio_playback') {
        next.audioPlayback = {
          trackId: op.itemId === 'audio' ? undefined : op.itemId,
          positionSeconds: op.positionSeconds ?? 0,
          durationSeconds: op.durationSeconds ?? 0,
          payloadJson: op.payloadJson ?? undefined,
          updatedAt: ts,
        };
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

  private scheduleRetry(includeDeferred = false): void {
    this.retryDeferred ||= includeDeferred;
    if (this.retryTimer || this.authPaused) return;
    const delay = this.retryDelayMs;
    this.retryDelayMs = Math.min(this.retryDelayMs * 2, 60_000);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      const includeDeferred = this.retryDeferred;
      this.retryDeferred = false;
      void this.flushOutbox(includeDeferred);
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
