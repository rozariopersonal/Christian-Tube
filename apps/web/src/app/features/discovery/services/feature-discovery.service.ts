import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { ApiService } from '../../../core/api/api.service';
import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import {
  DiscoverySurface,
  FeatureRecommendation,
  NudgeFeedbackAction,
  RecommendationsResponse,
} from '../models/feature-recommendation.model';

export const DISMISSED_NUDGE_KEY_PREFIX = 'ct_web_dismissed_nudge_';
const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;
export const GLOBAL_DISMISS_STORAGE_KEY = 'ct_web_global_nudge_dismissed_at';
export const GLOBAL_DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class FeatureDiscoveryService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly analytics = inject(WebAnalyticsService);
  private readonly tokenStore = inject(AuthTokenStore);

  readonly recommendation = signal<FeatureRecommendation | null>(null);
  readonly isLoading = signal(false);

  private readonly shownNudgeIds = new Set<string>();

  async loadRecommendation(surface: DiscoverySurface = 'feed'): Promise<void> {
    if (this.isGlobalDismissCooldownActive()) {
      this.recommendation.set(null);
      this.isLoading.set(false);
      return;
    }

    this.isLoading.set(true);
    try {
      const response = await firstValueFrom(
        this.api.get<RecommendationsResponse>('/api/analytics/recommendations', {
          deviceId: this.tokenStore.getDeviceId(),
          platform: 'web',
          surface,
        }),
      );

      if (
        !response ||
        response.cohort === 'holdout' ||
        !Array.isArray(response.recommendations) ||
        response.recommendations.length === 0
      ) {
        this.recommendation.set(null);
        return;
      }

      const eligible = response.recommendations.find(
        (rec) => !this.isLocallyDismissed(rec.featureKey),
      );

      if (!eligible) {
        this.recommendation.set(null);
        return;
      }

      this.recommendation.set(eligible);

      if (!this.shownNudgeIds.has(eligible.nudgeId)) {
        this.shownNudgeIds.add(eligible.nudgeId);
        this.postNudgeFeedback(eligible, 'shown');
        this.analytics.trackNudgeEvent('nudge_shown', eligible.featureKey, {
          nudgeId: eligible.nudgeId,
          cohort: eligible.cohort,
          triggerReason: eligible.triggerReason,
        });
      }
    } catch {
      this.recommendation.set(null);
    } finally {
      this.isLoading.set(false);
    }
  }

  acceptRecommendation(): void {
    const rec = this.recommendation();
    if (!rec) return;

    this.recommendation.set(null);
    this.postNudgeFeedback(rec, 'clicked');
    this.analytics.trackNudgeEvent('nudge_clicked', rec.featureKey, {
      nudgeId: rec.nudgeId,
      cohort: rec.cohort,
      triggerReason: rec.triggerReason,
    });
    void this.router.navigateByUrl(rec.targetRoute);
  }

  dismissRecommendation(): void {
    const rec = this.recommendation();
    if (!rec) return;

    this.recommendation.set(null);
    this.writeLocalDismissal(rec.featureKey);
    this.postNudgeFeedback(rec, 'dismissed');
    this.analytics.trackNudgeEvent('nudge_dismissed', rec.featureKey, {
      nudgeId: rec.nudgeId,
      cohort: rec.cohort,
      triggerReason: rec.triggerReason,
    });
  }

  private postNudgeFeedback(
    rec: FeatureRecommendation,
    action: NudgeFeedbackAction,
  ): void {
    this.api
      .post<unknown>('/api/analytics/nudge-feedback', {
        nudgeId: rec.nudgeId,
        deviceId: this.tokenStore.getDeviceId(),
        platform: 'web',
        featureKey: rec.featureKey,
        action,
        triggerReason: rec.triggerReason,
        cohort: rec.cohort,
      })
      .subscribe({
        error: () => {
          // Non-fatal feedback error
        },
      });
  }

  private isLocallyDismissed(featureKey: string): boolean {
    try {
      if (typeof localStorage === 'undefined') return false;
      const raw = localStorage.getItem(`${DISMISSED_NUDGE_KEY_PREFIX}${featureKey}`);
      if (!raw) return false;
      const dismissedUntil = Number(raw);
      if (!Number.isFinite(dismissedUntil)) return false;
      if (dismissedUntil > Date.now()) {
        return true;
      }
      localStorage.removeItem(`${DISMISSED_NUDGE_KEY_PREFIX}${featureKey}`);
      return false;
    } catch {
      return false;
    }
  }

  private isGlobalDismissCooldownActive(): boolean {
    try {
      if (typeof localStorage === 'undefined') return false;
      const raw = localStorage.getItem(GLOBAL_DISMISS_STORAGE_KEY);
      if (!raw) return false;
      const dismissedAt = Number(raw);
      if (!Number.isFinite(dismissedAt) || dismissedAt <= 0) {
        localStorage.removeItem(GLOBAL_DISMISS_STORAGE_KEY);
        return false;
      }
      if (Date.now() - dismissedAt < GLOBAL_DISMISS_COOLDOWN_MS) {
        return true;
      }
      localStorage.removeItem(GLOBAL_DISMISS_STORAGE_KEY);
      return false;
    } catch {
      return false;
    }
  }

  private writeLocalDismissal(featureKey: string): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const now = Date.now();
      localStorage.setItem(
        `${DISMISSED_NUDGE_KEY_PREFIX}${featureKey}`,
        String(now + DISMISS_COOLDOWN_MS),
      );
      localStorage.setItem(GLOBAL_DISMISS_STORAGE_KEY, String(now));
    } catch {
      // Ignore storage errors
    }
  }
}
