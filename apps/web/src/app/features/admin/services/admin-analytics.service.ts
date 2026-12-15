import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import {
  ActivityGridResponse,
  AdminAnalyticsPlatform,
  AiSearchQualityResponse,
  HeatmapResponse,
  HiddenGemsResponse,
  RollupResponse,
  SettingsHeatmapResponse,
} from '../models/admin-analytics.model';

@Injectable({ providedIn: 'root' })
export class AdminAnalyticsService {
  private readonly api = inject(ApiService);
  private loadSub: Subscription | null = null;
  private rollupSub: Subscription | null = null;

  readonly heatmap = signal<HeatmapResponse | null>(null);
  readonly settings = signal<SettingsHeatmapResponse | null>(null);
  readonly activityGrid = signal<ActivityGridResponse | null>(null);
  readonly hiddenGems = signal<HiddenGemsResponse | null>(null);
  readonly aiSearchQuality = signal<AiSearchQualityResponse | null>(null);

  readonly isLoading = signal<boolean>(false);
  readonly isRollingUp = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly days = signal<number>(30);
  readonly platform = signal<AdminAnalyticsPlatform>('all');

  loadAll(days?: number, platform?: AdminAnalyticsPlatform): void {
    if (days !== undefined) {
      this.days.set(days);
    }
    if (platform !== undefined) {
      this.platform.set(platform);
    }

    const params = {
      days: this.days(),
      platform: this.platform(),
    };

    this.loadSub?.unsubscribe();
    this.isLoading.set(true);
    this.error.set(null);

    this.loadSub = forkJoin({
      heatmap: this.api.get<HeatmapResponse>('/api/admin/analytics/heatmap', params),
      settings: this.api.get<SettingsHeatmapResponse>('/api/admin/analytics/settings', params),
      activityGrid: this.api.get<ActivityGridResponse>(
        '/api/admin/analytics/activity-grid',
        params,
      ),
      hiddenGems: this.api.get<HiddenGemsResponse>('/api/admin/analytics/hidden-gems', params),
      aiSearchQuality: this.api
        .get<AiSearchQualityResponse>('/api/admin/analytics/ai-search-quality', params)
        .pipe(catchError(() => of(null))),
    }).subscribe({
      next: (res) => {
        this.heatmap.set(res.heatmap);
        this.settings.set(res.settings);
        this.activityGrid.set(res.activityGrid);
        this.hiddenGems.set(res.hiddenGems);
        this.aiSearchQuality.set(res.aiSearchQuality);
        this.isLoading.set(false);
      },
      error: (err: unknown) => {
        this.error.set(this.formatError(err, 'Unable to load analytics data'));
        this.isLoading.set(false);
      },
    });
  }

  runRollup(): void {
    if (this.isRollingUp()) return;
    this.rollupSub?.unsubscribe();
    this.isRollingUp.set(true);
    this.error.set(null);

    this.rollupSub = this.api
      .post<RollupResponse>('/api/admin/analytics/rollup', { days: this.days() })
      .subscribe({
        next: () => {
          this.isRollingUp.set(false);
          this.loadAll();
        },
        error: (err: unknown) => {
          this.error.set(this.formatError(err, 'Unable to run analytics rollup'));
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
