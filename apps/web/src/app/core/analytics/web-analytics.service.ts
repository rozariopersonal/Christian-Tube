import { DOCUMENT } from '@angular/common';
import { Injectable, OnDestroy, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { ApiService } from '../api/api.service';
import { AuthTokenStore } from '../auth/auth-token.store';
import {
  AnalyticsBatchPayload,
  NudgeEventType,
  QueuedAnalyticsEvent,
  SETTING_DEFAULTS,
  featureKeyForRoute,
} from './analytics.catalog';

export const ANALYTICS_QUEUE_STORAGE_KEY = 'ct_web_analytics_queue_v1';
const MAX_QUEUE_SIZE = 500;
const MAX_BATCH_SIZE = 50;
const MAX_DWELL_MS = 14_400_000;
const FLUSH_INTERVAL_MS = 24 * 60 * 60 * 1000;
const LAST_SYNC_KEY = 'ct_web_analytics_last_sync_v1';

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `web_sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function clampDurationMs(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(MAX_DWELL_MS, Math.round(ms));
}

function stringifySettingValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function currentTzOffsetMinutes(): number {
  const offset = -new Date().getTimezoneOffset();
  return offset === 0 ? 0 : offset;
}

function enrichMetadata(
  metadata?: Record<string, unknown>,
): Record<string, unknown> {
  const cloned: Record<string, unknown> = metadata ? { ...metadata } : {};
  if (
    !Object.prototype.hasOwnProperty.call(cloned, 'tzOffsetMinutes') ||
    cloned['tzOffsetMinutes'] === undefined ||
    cloned['tzOffsetMinutes'] === null
  ) {
    cloned['tzOffsetMinutes'] = currentTzOffsetMinutes();
  }
  return cloned;
}

export interface AnalyticsSyncBatch {
  payload: AnalyticsBatchPayload;
  events: QueuedAnalyticsEvent[];
  remaining: number;
}

@Injectable({ providedIn: 'root' })
export class WebAnalyticsService implements OnDestroy {
  private readonly doc = inject(DOCUMENT);
  private readonly api = inject(ApiService, { optional: true });
  private readonly tokenStore = inject(AuthTokenStore);
  private readonly router = inject(Router, { optional: true });

  private readonly sessionId = generateSessionId();
  private queue: QueuedAnalyticsEvent[] = this.readQueue();
  private initialized = false;
  private flushing = false;
  private lastSyncAt = 0;
  private syncPreferences?: () => Promise<void>;
  private activeRoute: string | null = null;
  private activeRouteStartedAt: number | null = null;
  private routerSub: Subscription | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private visibilityListener: (() => void) | null = null;
  private pagehideListener: (() => void) | null = null;

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    const currentUrl = this.router?.url;
    if (currentUrl && currentUrl !== '/') {
      this.activeRoute = currentUrl;
      this.activeRouteStartedAt = Date.now();
    }

    if (this.router) {
      this.routerSub = this.router.events
        .pipe(filter((ev): ev is NavigationEnd => ev instanceof NavigationEnd))
        .subscribe((ev) => {
          const nextUrl = ev.urlAfterRedirects || ev.url;
          const now = Date.now();
          if (this.activeRoute !== null && this.activeRouteStartedAt !== null) {
            const elapsed = now - this.activeRouteStartedAt;
            if (nextUrl !== this.activeRoute || elapsed >= 100) {
              this.emitScreenView(this.activeRoute, elapsed, now);
            }
          }
          this.activeRoute = nextUrl;
          this.activeRouteStartedAt = now;
        });
    }

    if (this.doc && typeof this.doc.addEventListener === 'function') {
      this.visibilityListener = () => {
        if (this.doc.visibilityState === 'hidden') {
          this.closeActiveDwell(Date.now());
          this.flush();
        } else if (this.doc.visibilityState === 'visible') {
          if (this.activeRoute !== null) {
            this.activeRouteStartedAt = Date.now();
          }
          void this.flushWithPreferences();
        }
      };
      this.doc.addEventListener('visibilitychange', this.visibilityListener);
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this.pagehideListener = () => {
        this.closeActiveDwell(Date.now());
        this.flush();
      };
      window.addEventListener('pagehide', this.pagehideListener);
    }

    if (this.queue.length && this.syncDue()) void this.flushWithPreferences();
    this.scheduleFlush();

  }

  ngOnDestroy(): void {
    this.initialized = false;
    this.routerSub?.unsubscribe();
    this.routerSub = null;

    if (this.visibilityListener && this.doc?.removeEventListener) {
      this.doc.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }

    if (
      this.pagehideListener &&
      typeof window !== 'undefined' &&
      typeof window.removeEventListener === 'function'
    ) {
      window.removeEventListener('pagehide', this.pagehideListener);
      this.pagehideListener = null;
    }

    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  trackFeatureAction(
    featureKey: string,
    actionName: string,
    metadata?: Record<string, unknown>,
  ): void {
    this.enqueue({
      eventType: 'feature_action',
      featureKey: featureKey.slice(0, 64),
      actionName: actionName.slice(0, 256),
      ...(this.activeRoute ? { route: this.activeRoute.slice(0, 256) } : {}),
      durationMs: 0,
      sessionId: this.sessionId,
      ...(metadata !== undefined ? { metadata } : {}),
      clientTimestamp: new Date().toISOString(),
    });
  }

  trackSettingChange(
    settingKey: string,
    oldValue: unknown,
    newValue: unknown,
  ): void {
    const prevStr = stringifySettingValue(oldValue);
    const nextStr = stringifySettingValue(newValue);
    if (prevStr === nextStr) return;

    const hasDefault = Object.prototype.hasOwnProperty.call(
      SETTING_DEFAULTS,
      settingKey,
    );
    const isDefaultValue = hasDefault
      ? SETTING_DEFAULTS[settingKey] === nextStr
      : undefined;

    this.enqueue({
      eventType: 'setting_change',
      featureKey: 'settings',
      settingKey: settingKey.slice(0, 256),
      settingValue: nextStr.slice(0, 256),
      previousValue: prevStr.slice(0, 256),
      ...(isDefaultValue !== undefined ? { isDefaultValue } : {}),
      durationMs: 0,
      sessionId: this.sessionId,
      clientTimestamp: new Date().toISOString(),
    });
  }

  trackNudgeEvent(
    eventType: NudgeEventType,
    featureKey: string,
    meta: { nudgeId: string; cohort: string; triggerReason: string },
  ): void {
    this.enqueue({
      eventType,
      featureKey: featureKey.slice(0, 64),
      durationMs: 0,
      sessionId: this.sessionId,
      metadata: { ...meta },
      clientTimestamp: new Date().toISOString(),
    });
  }

  setPreferenceSync(sync: () => Promise<void>): void {
    this.syncPreferences = sync;
  }

  private lastSyncTime(): number {
    try {
      const stored = Number(localStorage.getItem(LAST_SYNC_KEY) || 0);
      return Number.isFinite(stored) ? Math.max(this.lastSyncAt, stored) : this.lastSyncAt;
    } catch {
      return this.lastSyncAt;
    }
  }

  private syncDue(): boolean {
    const last = this.lastSyncTime();
    return !last || Date.now() - last >= FLUSH_INTERVAL_MS;
  }

  private scheduleFlush(): void {
    if (this.flushTimer !== null) clearTimeout(this.flushTimer);
    const elapsed = Date.now() - this.lastSyncTime();
    const delay = this.lastSyncTime() && elapsed >= 0 && elapsed < FLUSH_INTERVAL_MS
      ? FLUSH_INTERVAL_MS - elapsed : FLUSH_INTERVAL_MS;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushWithPreferences().finally(() => {
        if (this.initialized && this.flushTimer === null) this.scheduleFlush();
      });
    }, delay);
  }

  private recordSync(): void {
    this.lastSyncAt = Date.now();
    if (this.initialized) this.scheduleFlush();
    try { localStorage.setItem(LAST_SYNC_KEY, String(this.lastSyncAt)); } catch { /* storage unavailable */ }
  }

  private async flushWithPreferences(): Promise<void> {
    if (!this.syncDue() || !this.queue.length) return;
    try { await this.syncPreferences?.(); } catch { /* retry on the next sync */ }
    this.flush();
  }

  /** Reserves a batch until the preference request has completed. */
  reserveForPreferenceSync(): AnalyticsSyncBatch | null {
    if (this.flushing || !this.queue.length || !this.syncDue()) return null;
    return this.makeBatch(MAX_BATCH_SIZE);
  }

  private makeBatch(maxCount: number): AnalyticsSyncBatch | null {
    const events: QueuedAnalyticsEvent[] = [];
    // Leave room for preference fields within browser keepalive limits.
    let bytes = 0;
    const encoder = new TextEncoder();
    for (const event of this.queue.slice(0, Math.min(maxCount, MAX_BATCH_SIZE))) {
      const size = encoder.encode(JSON.stringify(event)).length;
      if (events.length && bytes + size > 48_000) break;
      events.push(event);
      bytes += size;
    }
    if (!events.length) return null;
    const payload: AnalyticsBatchPayload = {
      deviceId: this.tokenStore.getDeviceId(),
      platform: 'web',
      appVersion: this.resolveAppVersion(),
      events: events.map(event => this.withTzOffset(event)),
    };
    this.flushing = true;
    return { payload, events, remaining: this.queue.length - events.length };
  }

  finishPreferenceSync(batch: AnalyticsSyncBatch, accepted: boolean): void {
    if (accepted) {
      this.recordSync();
      const sent = new Set(batch.events);
      this.queue = this.queue.filter(event => !sent.has(event));
      this.persistQueue();
    }
    this.flushing = false;
    if (accepted && batch.remaining > 0) this.drain(batch.remaining);
  }

  private drain(remaining: number): void {
    if (!this.api || this.flushing || remaining <= 0) return;
    const batch = this.makeBatch(remaining);
    if (!batch) return;
    try {
      this.api.post<unknown>('/api/analytics/events', batch.payload).subscribe({
        next: () => {
          this.recordSync();
          const sent = new Set(batch.events);
          this.queue = this.queue.filter(event => !sent.has(event));
          this.persistQueue();
          this.flushing = false;
          this.drain(remaining - batch.events.length);
        },
        error: () => { this.flushing = false; },
      });
    } catch {
      this.flushing = false;
    }
  }

  flush(): void {
    if (this.syncDue()) this.drain(this.queue.length);
  }

  queuedCount(): number {
    return this.queue.length;
  }

  private closeActiveDwell(now: number): void {
    if (this.activeRoute === null || this.activeRouteStartedAt === null) return;
    const elapsed = now - this.activeRouteStartedAt;
    this.emitScreenView(this.activeRoute, elapsed, now);
    this.activeRouteStartedAt = null;
  }

  private emitScreenView(route: string, elapsedMs: number, nowMs: number): void {
    const cleanRoute = route.split('?')[0].split('#')[0] || '/';
    const featureKey = featureKeyForRoute(cleanRoute);
    this.enqueue({
      eventType: 'screen_view',
      featureKey,
      screenName: featureKey,
      route: cleanRoute.slice(0, 256),
      durationMs: clampDurationMs(elapsedMs),
      sessionId: this.sessionId,
      clientTimestamp: new Date(nowMs).toISOString(),
    });
  }

  private resolveAppVersion(): string {
    const runtimeVersion =
      typeof window !== 'undefined'
        ? (window as { __APP_CONFIG__?: { appVersion?: string } })
            .__APP_CONFIG__?.appVersion
        : undefined;
    if (typeof runtimeVersion === 'string' && runtimeVersion.trim().length > 0) {
      return runtimeVersion.trim().slice(0, 64);
    }
    return 'web-2.0';
  }

  private withTzOffset(event: QueuedAnalyticsEvent): QueuedAnalyticsEvent {
    return {
      ...event,
      metadata: enrichMetadata(event.metadata),
    };
  }

  private enqueue(event: QueuedAnalyticsEvent): void {
    this.queue.push(this.withTzOffset(event));
    if (this.queue.length > MAX_QUEUE_SIZE) {
      this.queue = this.queue.slice(this.queue.length - MAX_QUEUE_SIZE);
    }
    this.persistQueue();
  }

  private readQueue(): QueuedAnalyticsEvent[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(ANALYTICS_QUEUE_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.slice(-MAX_QUEUE_SIZE) as QueuedAnalyticsEvent[];
    } catch {
      return [];
    }
  }

  private persistQueue(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(
        ANALYTICS_QUEUE_STORAGE_KEY,
        JSON.stringify(this.queue),
      );
    } catch {
      // Ignore storage quota / private browsing errors
    }
  }
}
