import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, Subscription, catchError, forkJoin, of } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import {
  ActivityGridResponse,
  AdminAnalyticsPlatform,
  AdminTimeBasis,
  AdminTimeMode,
  AiSearchQualityResponse,
  HeatmapResponse,
  HiddenGemsResponse,
  RollupResponse,
  SettingsHeatmapResponse,
  UsageTrendsResponse,
} from '../models/admin-analytics.model';

@Injectable({ providedIn: 'root' })
export class AdminAnalyticsService {
  private readonly api = inject(ApiService);
  private readonly toast = inject(CaToastService);
  private loadSub: Subscription | null = null;
  private rollupSub: Subscription | null = null;
  private timeSub: Subscription | null = null;
  private gridSub: Subscription | null = null;

  readonly heatmap = signal<HeatmapResponse | null>(null);
  readonly settings = signal<SettingsHeatmapResponse | null>(null);
  readonly activityGrid = signal<ActivityGridResponse | null>(null);
  readonly hiddenGems = signal<HiddenGemsResponse | null>(null);
  readonly aiSearchQuality = signal<AiSearchQualityResponse | null>(null);
  readonly usageTrends = signal<UsageTrendsResponse | null>(null);

  readonly isLoading = signal<boolean>(false);
  readonly isUpdatingTime = signal<boolean>(false);
  readonly isUpdatingGrid = signal<boolean>(false);
  readonly isRollingUp = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly days = signal<number>(30);
  readonly platform = signal<AdminAnalyticsPlatform>('android');
  readonly timeMode = signal<AdminTimeMode>('ops');
  readonly activityFeatureKey = signal<string>('all');

  getLocalTzOffsetMinutes(): number {
    const raw = -new Date().getTimezoneOffset();
    const clamped = Math.max(-720, Math.min(840, Math.round(raw)));
    return Object.is(clamped, -0) ? 0 : clamped;
  }

  resolveTimeParams(mode: AdminTimeMode = this.timeMode()): {
    tzOffsetMinutes: number;
    timeBasis: AdminTimeBasis;
  } {
    if (mode === 'utc') {
      return { tzOffsetMinutes: 0, timeBasis: 'ops' };
    }
    return {
      tzOffsetMinutes: this.getLocalTzOffsetMinutes(),
      timeBasis: mode === 'user_local' ? 'user_local' : 'ops',
    };
  }

  getUsageTrends(
    days: number,
    platform: AdminAnalyticsPlatform,
    tzOffsetMinutes: number,
    timeBasis: AdminTimeBasis,
  ): Observable<UsageTrendsResponse> {
    return this.api.get<UsageTrendsResponse>('/api/admin/analytics/usage-trends', {
      days,
      platform,
      tzOffsetMinutes,
      timeBasis,
    });
  }

  getActivityGrid(
    days: number,
    platform: AdminAnalyticsPlatform,
    tzOffsetMinutes?: number,
    timeBasis?: AdminTimeBasis,
    featureKey?: string,
  ): Observable<ActivityGridResponse> {
    const params: Record<string, string | number | undefined> = {
      days,
      platform,
    };
    if (tzOffsetMinutes !== undefined && Number.isFinite(tzOffsetMinutes)) {
      const normalized = Math.round(tzOffsetMinutes);
      params['tzOffsetMinutes'] = Object.is(normalized, -0) ? 0 : normalized;
    }
    if (timeBasis !== undefined) {
      params['timeBasis'] = timeBasis;
    }
    const trimmedFeature = featureKey?.trim();
    if (trimmedFeature && trimmedFeature !== 'all') {
      params['featureKey'] = trimmedFeature;
    }
    return this.api.get<ActivityGridResponse>('/api/admin/analytics/activity-grid', params);
  }

  loadAll(days?: number, platform?: AdminAnalyticsPlatform): void {
    if (days !== undefined) {
      this.days.set(days);
    }
    if (platform !== undefined) {
      this.platform.set(platform);
    }

    const currentDays = this.days();
    const currentPlatform = this.platform();
    const params = {
      days: currentDays,
      platform: currentPlatform,
    };
    const { tzOffsetMinutes, timeBasis } = this.resolveTimeParams();

    this.loadSub?.unsubscribe();
    this.timeSub?.unsubscribe();
    this.gridSub?.unsubscribe();
    this.isLoading.set(true);
    this.isUpdatingTime.set(false);
    this.isUpdatingGrid.set(false);
    this.error.set(null);

    this.loadSub = forkJoin({
      heatmap: this.api.get<HeatmapResponse>('/api/admin/analytics/heatmap', params),
      settings: this.api.get<SettingsHeatmapResponse>('/api/admin/analytics/settings', params),
      activityGrid: this.getActivityGrid(
        currentDays,
        currentPlatform,
        tzOffsetMinutes,
        timeBasis,
        this.activityFeatureKey(),
      ),
      hiddenGems: this.api.get<HiddenGemsResponse>('/api/admin/analytics/hidden-gems', params),
      aiSearchQuality: this.api
        .get<AiSearchQualityResponse>('/api/admin/analytics/ai-search-quality', params)
        .pipe(catchError(() => of(null))),
      usageTrends: this.getUsageTrends(
        currentDays,
        currentPlatform,
        tzOffsetMinutes,
        timeBasis,
      ).pipe(catchError(() => of(null))),
    }).subscribe({
      next: (res) => {
        this.heatmap.set(res.heatmap);
        this.settings.set(res.settings);
        this.activityGrid.set(res.activityGrid);
        this.hiddenGems.set(res.hiddenGems);
        this.aiSearchQuality.set(res.aiSearchQuality);
        this.usageTrends.set(res.usageTrends);
        this.isLoading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(this.formatError(err, 'Unable to load analytics data'));
        this.isLoading.set(false);
      },
    });
  }

  setTimeMode(mode: AdminTimeMode): void {
    if (this.timeMode() === mode && this.usageTrends() !== null) return;
    this.timeMode.set(mode);

    const currentDays = this.days();
    const currentPlatform = this.platform();
    const { tzOffsetMinutes, timeBasis } = this.resolveTimeParams(mode);

    this.timeSub?.unsubscribe();
    this.gridSub?.unsubscribe();
    this.isUpdatingTime.set(true);
    this.isUpdatingGrid.set(false);

    this.timeSub = forkJoin({
      usageTrends: this.getUsageTrends(
        currentDays,
        currentPlatform,
        tzOffsetMinutes,
        timeBasis,
      ).pipe(catchError(() => of(null))),
      activityGrid: this.getActivityGrid(
        currentDays,
        currentPlatform,
        tzOffsetMinutes,
        timeBasis,
        this.activityFeatureKey(),
      ).pipe(catchError(() => of(this.activityGrid()))),
    }).subscribe({
      next: (res) => {
        this.usageTrends.set(res.usageTrends);
        this.activityGrid.set(res.activityGrid);
        this.isUpdatingTime.set(false);
      },
      error: () => {
        this.isUpdatingTime.set(false);
      },
    });
  }

  setActivityFeatureKey(featureKey: string): void {
    const normalized = featureKey?.trim() || 'all';
    this.activityFeatureKey.set(normalized);

    const { tzOffsetMinutes, timeBasis } = this.resolveTimeParams();
    this.gridSub?.unsubscribe();
    this.isUpdatingGrid.set(true);

    this.gridSub = this.getActivityGrid(
      this.days(),
      this.platform(),
      tzOffsetMinutes,
      timeBasis,
      normalized,
    )
      .pipe(catchError(() => of(this.activityGrid())))
      .subscribe({
        next: (grid) => {
          this.activityGrid.set(grid);
          this.isUpdatingGrid.set(false);
        },
        error: () => {
          this.isUpdatingGrid.set(false);
        },
      });
  }

  clearError(): void {
    this.error.set(null);
  }

  runRollup(): void {
    if (this.isRollingUp()) return;
    this.rollupSub?.unsubscribe();
    this.isRollingUp.set(true);
    this.error.set(null);

    this.rollupSub = this.api
      .post<RollupResponse>('/api/admin/analytics/rollup', { days: this.days() })
      .subscribe({
        next: (res) => {
          this.isRollingUp.set(false);
          this.toast.show(
            `Rollup complete: ${res.daysProcessed} days, ${res.rowsUpserted} rows updated`,
            'success',
          );
          this.loadAll();
        },
        error: (err: unknown) => {
          const msg = this.formatError(err, 'Unable to run analytics rollup');
          this.error.set(msg);
          this.toast.show(msg, 'error');
          this.isRollingUp.set(false);
        },
      });
  }

  private formatError(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const serverMsg =
        typeof err.error === 'object' && err.error?.message
          ? String(err.error.message)
          : err.statusText;
      return `Error ${err.status}: ${serverMsg || fallback}`;
    }
    return err instanceof Error ? err.message : fallback;
  }
}
