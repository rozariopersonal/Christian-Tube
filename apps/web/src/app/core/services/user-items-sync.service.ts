import { HttpErrorResponse } from '@angular/common/http';
import {
  Injectable,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';
import { CaToastService } from '../../shared/ui/feedback/ca-toast.service';
import { UserSyncService } from './user-sync.service';

export interface SyncUserItem {
  id: string;
  userId?: string;
  itemType: 'highlight' | 'bookmark' | 'note' | 'text_range';
  feature: 'bible' | 'book' | 'article' | 'video' | 'short';
  targetId: string;
  versionId?: string;
  book?: string;
  chapter?: number;
  verseStart?: number;
  verseEnd?: number;
  startOffset?: number;
  endOffset?: number;
  color?: string | null;
  colorIndex?: number | null;
  text?: string;
  contextText?: string | null;
  payloadJson?: string | null;
  deleted: boolean;
  updatedAt: string;
  createdAt?: string;
}

const KEY_PENDING_PREFIX = 'ct_web_user_items_pending_v1_';
const KEY_CURSOR_PREFIX = 'ct_web_user_items_cursor_v1_';

@Injectable({ providedIn: 'root' })
export class UserItemsSyncService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly userSync = inject(UserSyncService);
  private readonly toast = inject(CaToastService);

  readonly remoteItems = signal<SyncUserItem[]>([]);
  readonly pendingItems = signal<Record<string, SyncUserItem>>({});
  readonly isSyncing = signal<boolean>(false);
  readonly syncError = signal<string | null>(null);
  readonly lastSyncedAt = signal<string | null>(null);

  readonly pendingCount = computed(
    () => Object.keys(this.pendingItems()).length,
  );

  /** Unified LWW-merged active (non-deleted) user items across all features. */
  readonly mergedItems = computed<SyncUserItem[]>(() => {
    const byId = new Map<string, SyncUserItem>();
    for (const item of this.remoteItems()) {
      byId.set(item.id, item);
    }
    for (const item of Object.values(this.pendingItems())) {
      const existing = byId.get(item.id);
      if (!existing || this.compareUpdatedAt(item.updatedAt, existing.updatedAt) >= 0) {
        byId.set(item.id, item);
      }
    }
    return [...byId.values()]
      .filter((item) => !item.deleted)
      .sort((a, b) => this.compareUpdatedAt(b.updatedAt, a.updatedAt));
  });

  private activeUserId: string | null = null;
  private authPaused = false;
  private wasExpired = false;
  private syncAllowed = false;
  private lastPullAt = 0;
  private lastSuccessfulPullAt = 0;
  private inFlightSync: Promise<void> | null = null;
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
              this.pendingItems.set(this.readPendingMap(user.id));
              this.remoteItems.set([]);
            }
            this.syncAllowed = false;
            return;
          }
          const changed = this.activeUserId !== user.id;
          const resumed = !this.syncAllowed;
          this.syncAllowed = true;
          this.activeUserId = user.id;
          if (!expired) {
            this.authPaused = false;
          }
          if (changed) {
            this.pendingItems.set(this.readPendingMap(user.id));
            this.remoteItems.set([]);
            this.syncError.set(null);
            this.lastSyncedAt.set(null);
            this.lastPullAt = 0;
            this.lastSuccessfulPullAt = 0;
          }
          if (changed || resumed || recovered) {
            void this.pullAndFlush(true);
          }
        } else if (this.activeUserId !== null) {
          this.clearRetryTimer();
          this.activeUserId = null;
          this.syncAllowed = false;
          this.authPaused = false;
          this.lastPullAt = 0;
          this.lastSuccessfulPullAt = 0;
          this.retryDelayMs = 2000;
          this.isSyncing.set(false);
          this.syncError.set(null);
          this.lastSyncedAt.set(null);
          this.pendingItems.set({});
          this.remoteItems.set([]);
        }
      });
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        if (this.activeUserId) void this.pullAndFlush(true);
      });
      window.addEventListener('visibilitychange', () => {
        if (
          typeof document !== 'undefined' &&
          document.visibilityState === 'visible' &&
          this.activeUserId
        ) {
          if (Date.now() - this.lastSuccessfulPullAt >= 5 * 60_000) {
            void this.pullAndFlush(false);
          } else {
            void this.flushOutbox();
          }
        }
      });
      window.addEventListener('storage', (ev) => {
        if (this.activeUserId && ev.key === this.pendingKey(this.activeUserId)) {
          this.pendingItems.set(this.readPendingMap(this.activeUserId));
        }
      });
    }
  }

  userCacheKey(baseKey: string): string {
    return this.userSync.userCacheKey(baseKey);
  }

  clearSyncError(): void {
    this.syncError.set(null);
  }

  enqueueItem(
    input: Omit<SyncUserItem, 'updatedAt' | 'userId'> & { updatedAt?: string },
  ): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId || !input.id) return;
    const item: SyncUserItem = {
      ...input,
      userId,
      updatedAt:
        input.updatedAt ??
        new Date(this.userSync.nowServerAligned()).toISOString(),
    };
    const map = this.readPendingMap(userId);
    map[item.id] = item;
    this.writePendingMap(userId, map);
    void this.flushOutbox();
  }

  /** Soft-deletes an item optimistically and enqueues the tombstone for sync. */
  deleteItemOptimistically(item: SyncUserItem): void {
    this.enqueueItem({
      ...item,
      deleted: true,
    });
  }

  /** Restores a previously deleted item (used for Undo). */
  restoreItem(item: SyncUserItem): void {
    this.enqueueItem({
      ...item,
      deleted: false,
    });
  }

  async pullAndFlush(force = false, preserveError = false): Promise<void> {
    const userId = this.auth.currentUser()?.id;
    if (!userId || !this.auth.canSync()) return;
    const now = Date.now();
    if (!force && now - this.lastPullAt < 15_000) return;
    if (this.inFlightSync) return this.inFlightSync;

    this.lastPullAt = now;
    this.inFlightSync = (async () => {
      this.isSyncing.set(true);
      if (!preserveError) {
        this.syncError.set(null);
      }
      try {
        await this.flushOutbox();
        if (this.authPaused) return;
        const cursor = this.readCursor(userId);
        const res = await firstValueFrom(
          this.api.get<{
            serverTime?: number;
            updatedAt?: string;
            items?: SyncUserItem[];
          }>('/api/user/items', cursor ? { after: cursor } : undefined),
        );
        if (this.auth.currentUser()?.id === userId && Array.isArray(res?.items)) {
          this.remoteItems.set(
            cursor
              ? this.mergeRemoteLww(this.remoteItems(), res.items)
              : res.items,
          );
          const nextCursor =
            res.updatedAt ||
            (typeof res.serverTime === 'number' && res.serverTime > 0
              ? new Date(res.serverTime).toISOString()
              : new Date().toISOString());
          if (!cursor || this.compareUpdatedAt(nextCursor, cursor) >= 0) {
            this.writeCursor(userId, nextCursor);
          }
          this.lastSyncedAt.set(new Date().toISOString());
          this.lastSuccessfulPullAt = Date.now();
        }
        this.retryDelayMs = 2000;
      } catch (err) {
        if (err instanceof HttpErrorResponse && err.status === 401) {
          this.authPaused = true;
          this.auth.markSessionRejected();
          return;
        }
        const message =
          'Could not sync saved items. Changes stay saved on this device.';
        this.syncError.set(message);
        if (force) {
          this.toast.show(message, 'error');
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
    const entries = Object.entries(currentMap).filter(
      ([, v]) => v.userId === userId,
    );
    if (entries.length === 0) return;

    const toRemove = new Set<string>();
    let shouldRetry = false;
    let hadRejected = false;
    let hadPermanentFailure = false;

    try {
      const res = await firstValueFrom(
        this.api.post<{
          results?: Array<{ id: string; status: 'ok' | 'rejected' | 'retry' }>;
        }>('/api/user/items', {
          items: entries.map(([, item]) => item),
        }),
      );
      const statusMap = new Map(
        (res?.results || []).map((r) => [r.id, r.status]),
      );
      for (const [id] of entries) {
        const st = statusMap.get(id);
        if (st === 'ok') {
          toRemove.add(id);
        } else if (st === 'rejected') {
          toRemove.add(id);
          hadRejected = true;
        } else {
          shouldRetry = true;
        }
      }
      if (hadRejected) {
        const msg =
          'Some saved item changes were rejected by the server and rolled back.';
        this.syncError.set(msg);
        this.toast.show(msg, 'error');
      } else if (!shouldRetry) {
        this.syncError.set(null);
        this.lastSyncedAt.set(new Date().toISOString());
      }
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 401) {
        this.authPaused = true;
        this.auth.markSessionRejected();
        return;
      }
      if (
        err instanceof HttpErrorResponse &&
        (err.status === 400 || err.status === 404 || err.status === 422)
      ) {
        for (const [id] of entries) toRemove.add(id);
        hadPermanentFailure = true;
        const msg =
          'Could not save item changes. Reverted to the latest synced version.';
        this.syncError.set(msg);
        this.toast.show(msg, 'error');
      } else {
        shouldRetry = true;
        this.syncError.set(
          'Offline or server unavailable. Will retry syncing saved items.',
        );
      }
    }

    if (toRemove.size > 0) {
      const latestMap = this.readPendingMap(userId);
      for (const id of toRemove) {
        const sent = currentMap[id];
        const latest = latestMap[id];
        if (!latest || (sent && latest.updatedAt === sent.updatedAt)) {
          delete latestMap[id];
        }
      }
      this.writePendingMap(userId, latestMap);
    }

    if (shouldRetry) {
      this.scheduleRetry();
    } else if ((hadRejected || hadPermanentFailure) && !this.authPaused) {
      this.scheduleRollbackRefresh(userId);
    }
  }

  private scheduleRollbackRefresh(userId: string): void {
    // Clear cursor so rollback pull gets the authoritative snapshot.
    this.removeCursor(userId);
    void (async () => {
      if (this.inFlightSync) await this.inFlightSync;
      if (this.auth.currentUser()?.id === userId && !this.authPaused) {
        await this.pullAndFlush(true, true);
      }
    })();
  }

  private mergeRemoteLww(
    current: SyncUserItem[],
    incoming: SyncUserItem[],
  ): SyncUserItem[] {
    const byId = new Map<string, SyncUserItem>();
    for (const item of current) {
      byId.set(item.id, item);
    }
    for (const r of incoming) {
      if (r.deleted) {
        byId.delete(r.id);
        continue;
      }
      const existing = byId.get(r.id);
      if (!existing || this.compareUpdatedAt(r.updatedAt, existing.updatedAt) >= 0) {
        byId.set(r.id, r);
      }
    }
    return [...byId.values()];
  }

  private compareUpdatedAt(a: string, b: string): number {
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
      return ta - tb;
    }
    return a.localeCompare(b);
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

  private clearRetryTimer(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private pendingKey(userId: string): string {
    return `${KEY_PENDING_PREFIX}${userId}`;
  }

  private cursorKey(userId: string): string {
    return `${KEY_CURSOR_PREFIX}${userId}`;
  }

  private readCursor(userId: string): string | null {
    try {
      const raw = localStorage.getItem(this.cursorKey(userId));
      return raw && raw.trim() ? raw.trim() : null;
    } catch {
      return null;
    }
  }

  private writeCursor(userId: string, cursor: string): void {
    try {
      localStorage.setItem(this.cursorKey(userId), cursor);
    } catch {
      // ignore
    }
  }

  private removeCursor(userId: string): void {
    try {
      localStorage.removeItem(this.cursorKey(userId));
    } catch {
      // ignore
    }
  }

  private readPendingMap(userId: string): Record<string, SyncUserItem> {
    try {
      const raw = localStorage.getItem(this.pendingKey(userId));
      const parsed = raw ? (JSON.parse(raw) as unknown) : {};
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, SyncUserItem>)
        : {};
    } catch {
      return {};
    }
  }

  private writePendingMap(
    userId: string,
    map: Record<string, SyncUserItem>,
  ): void {
    if (this.activeUserId === userId) {
      this.pendingItems.set({ ...map });
    }
    try {
      localStorage.setItem(this.pendingKey(userId), JSON.stringify(map));
    } catch {
      // ignore
    }
  }
}
