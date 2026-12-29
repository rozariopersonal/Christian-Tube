import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ActivityGridCell,
  AdminTimeMode,
  FeatureHeatmapRow,
} from '../models/admin-analytics.model';
import { CaProgressComponent } from '../../../shared/ui/feedback/ca-progress.component';
import { CaSkeletonComponent } from '../../../shared/ui/feedback/ca-skeleton.component';
import { CaButtonComponent } from '../../../shared/ui/primitives/ca-button.component';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';
import { UsageTrendsPanelComponent } from '../components/usage-trends-panel.component';
import {
  featureDisplayLabel,
  formatTzOffsetLabel,
} from '../components/usage-trends-chart.helper';
import { AdminAnalyticsService } from '../services/admin-analytics.service';

type SortColumn =
  | 'label'
  | 'adoptionPct'
  | 'activeActors'
  | 'eventsPerUser'
  | 'avgDwellSec'
  | 'repeat7dPct'
  | 'hiddenGemScore'
  | 'trendDeltaPct';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const HOURS = Array.from({ length: 24 }, (_, i) => i);

@Component({
  selector: 'app-admin-analytics',
  standalone: true,
  imports: [RouterLink, CaButtonComponent, CaChipComponent, CaProgressComponent, CaSkeletonComponent, UsageTrendsPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="analytics-page max-width-box">
      <nav class="console-nav" aria-label="Admin console navigation">
        <a routerLink="/admin/analytics" class="console-link active" aria-current="page">
          <span class="material-symbols-rounded" aria-hidden="true">analytics</span>
          <span>Analytics</span>
        </a>
        <a routerLink="/admin/users" class="console-link">
          <span class="material-symbols-rounded" aria-hidden="true">group</span>
          <span>Users</span>
        </a>
      </nav>

      <header class="page-header">
        <div class="title-block">
          <div class="eyebrow">
            <span class="material-symbols-rounded" aria-hidden="true">analytics</span>
            <span>Admin Insights</span>
          </div>
          <h1 class="font-display">Android Analytics</h1>
          <p class="subtitle">
            Android feature adoption, release readiness, usage trends &amp; 7×24 activity
            @if (lastUpdatedLabel(); as updated) {
              · <span class="updated-meta tabular-nums">Updated {{ updated }}</span>
            }
          </p>
        </div>

        <div class="actions-bar">
          <ca-button
            label="Refresh"
            leadingIcon="refresh"
            variant="tonal"
            [disabled]="analytics.isLoading() || analytics.isRollingUp()"
            [loading]="analytics.isLoading() && !!analytics.heatmap()"
            (clicked)="analytics.loadAll()"
          />
          <ca-button
            label="Run Rollup"
            leadingIcon="bolt"
            [disabled]="analytics.isLoading()"
            [loading]="analytics.isRollingUp()"
            (clicked)="analytics.runRollup()"
          />
        </div>
      </header>

      <section class="filter-bar" aria-label="Analytics filters">
        <div class="filter-group" role="group" aria-label="Time window">
          <span class="filter-label">Window</span>
          @for (d of dayOptions; track d) {
            <ca-chip
              variant="filter"
              size="sm"
              [label]="d + 'd'"
              [disabled]="analytics.isLoading() || analytics.isRollingUp()"
              [selected]="analytics.days() === d"
              [attr.data-days]="d"
              (clicked)="selectDays(d)"
            />
          }
        </div>
      </section>

      @if (analytics.isLoading() && analytics.heatmap()) {
        <div class="refresh-progress" role="status" aria-live="polite" aria-label="Refreshing analytics">
          <ca-progress variant="linear" [thickness]="3" />
        </div>
      }

      @if (analytics.error(); as errMsg) {
        <div class="state-card error-card" role="alert">
          <span class="material-symbols-rounded state-icon" aria-hidden="true">error</span>
          <div class="state-copy">
            <strong>{{ analytics.heatmap() ? 'Could not refresh analytics' : 'Failed to load analytics' }}</strong>
            <p>{{ errMsg }}</p>
          </div>
          <div class="state-actions">
            @if (analytics.heatmap()) {
              <ca-button
                variant="outlined"
                size="sm"
                data-testid="dismiss-error-btn"
                (clicked)="analytics.clearError()"
              >
                Dismiss
              </ca-button>
            }
            <ca-button variant="filled" size="sm" (clicked)="analytics.loadAll()">
              Retry
            </ca-button>
          </div>
        </div>
      }

      @if (analytics.isLoading() && !analytics.heatmap()) {
        <div class="analytics-skeleton" role="status" aria-busy="true">
          <span class="sr-only">Loading analytics heatmap... Aggregating feature adoption, settings churn, and activity grid.</span>
          <div class="kpi-strip" aria-hidden="true">
            @for (i of skeletonKpis; track i) {
              <div class="kpi-card skeleton-kpi">
                <ca-skeleton width="58%" height="12px" />
                <ca-skeleton width="42%" height="28px" />
                <ca-skeleton width="70%" height="10px" />
              </div>
            }
          </div>
          <div class="panel skeleton-panel" aria-hidden="true">
            <ca-skeleton width="32%" height="18px" />
            <ca-skeleton width="54%" height="12px" />
            <ca-skeleton width="100%" height="140px" />
          </div>
          <div class="split-grid" aria-hidden="true">
            <div class="panel skeleton-panel">
              <ca-skeleton width="48%" height="16px" />
              <ca-skeleton preset="text" />
            </div>
            <div class="panel skeleton-panel">
              <ca-skeleton width="48%" height="16px" />
              <ca-skeleton preset="text" />
            </div>
          </div>
        </div>
      } @else if (!analytics.error() && isEmpty()) {
        <div class="state-card" role="status">
          <span class="material-symbols-rounded state-icon" aria-hidden="true">query_stats</span>
          <div class="state-copy">
            <strong>No analytics recorded yet</strong>
            <p>
              Try widening the window, refreshing, or running a rollup.
            </p>
          </div>
          <div class="state-actions">
            <ca-button variant="outlined" size="sm" (clicked)="analytics.loadAll()">
              Refresh
            </ca-button>
            <ca-button variant="filled" size="sm" (clicked)="analytics.runRollup()">
              Run Rollup
            </ca-button>
          </div>
        </div>
      } @else if (analytics.heatmap(); as hm) {
        <!-- 1. KPI Summary Strip -->
        <section class="kpi-strip" aria-label="Key metrics">
          <article class="kpi-card">
            <span class="kpi-label">Active Users / Devices</span>
            <span class="kpi-value tabular-nums">{{ hm.totalActiveActors }}</span>
            <span class="kpi-meta">{{ hm.days }}d · {{ platformLabel(hm.platform) }}</span>
          </article>

          <article class="kpi-card">
            <span class="kpi-label">Total Events</span>
            <span class="kpi-value tabular-nums">{{ hm.totalEvents }}</span>
            <span class="kpi-meta">{{ hm.features.length }} tracked features</span>
          </article>

          <article class="kpi-card">
            <span class="kpi-label">Avg Session Dwell</span>
            <span class="kpi-value tabular-nums">{{ formatDwell(hm.avgSessionDwellSec) }}</span>
            <span class="kpi-meta">Across screen views</span>
          </article>

          <article class="kpi-card">
            <span class="kpi-label">Top Hidden Gem</span>
            @if (topGem(); as gem) {
              <span class="kpi-value kpi-title">{{ gem.label }}</span>
              <span class="kpi-meta">
                Score {{ gem.hiddenGemScore }} · {{ gem.adoptionPct }}% adoption
              </span>
            } @else {
              <span class="kpi-value kpi-title">None yet</span>
              <span class="kpi-meta">Requires &lt; 30% adoption</span>
            }
          </article>

          <article class="kpi-card">
            <span class="kpi-label">Discovery Lift</span>
            <span
              class="kpi-value tabular-nums"
              [class.pos]="hm.nudgeSummary.liftPct > 0"
              [class.neg]="hm.nudgeSummary.liftPct < 0"
            >
              {{ formatSignedPct(hm.nudgeSummary.liftPct) }}
            </span>
            <span class="kpi-meta">
              {{ hm.nudgeSummary.treatmentConversionPct }}% vs
              {{ hm.nudgeSummary.holdoutConversionPct }}% holdout
            </span>
          </article>
        </section>

        <!-- 1b. Usage Trends & Release Operations -->
        <app-usage-trends-panel
          [data]="analytics.usageTrends()"
          [loading]="analytics.isLoading()"
          [updating]="analytics.isUpdatingTime()"
          [timeMode]="analytics.timeMode()"
          [localOffsetMinutes]="analytics.getLocalTzOffsetMinutes()"
          (timeModeChange)="selectTimeMode($event)"
        />

        <!-- 2. Hidden Gems Spotlight -->
        <section class="panel" aria-label="Hidden Gems Spotlight">
          <div class="panel-head">
            <div>
              <h2>Hidden Gems Spotlight</h2>
              <p class="panel-sub">
                Under-adopted features (&lt; 30%) with strong repeat usage and dwell
              </p>
            </div>
          </div>

          @if (spotlightGems().length === 0) {
            <p class="muted-note">No qualifying hidden gems in this window.</p>
          } @else {
            <div class="gems-grid">
              @for (gem of spotlightGems(); track gem.featureKey) {
                <article class="gem-card">
                  <div class="gem-top">
                    <div>
                      <h3 class="gem-name">{{ gem.label }}</h3>
                      <span class="gem-key">{{ gem.featureKey }}</span>
                    </div>
                    <span class="gem-badge tabular-nums">Gem {{ gem.hiddenGemScore }}</span>
                  </div>
                  <div class="gem-metrics">
                    <div class="gem-stat">
                      <span class="gem-stat-lbl">Adoption</span>
                      <span class="gem-stat-val tabular-nums">{{ gem.adoptionPct }}%</span>
                    </div>
                    <div class="gem-stat">
                      <span class="gem-stat-lbl">7d Repeat</span>
                      <span class="gem-stat-val tabular-nums">{{ gem.repeat7dPct }}%</span>
                    </div>
                    <div class="gem-stat">
                      <span class="gem-stat-lbl">Avg Dwell</span>
                      <span class="gem-stat-val tabular-nums">
                        {{ formatDwell(gem.avgDwellSec) }}
                      </span>
                    </div>
                  </div>
                </article>
              }
            </div>
          }
        </section>

        <!-- 3. Feature Usage Heatmap Table -->
        <section class="panel" aria-label="Feature Usage Heatmap">
          <div class="panel-head">
            <div>
              <h2>Feature Usage Heatmap</h2>
              <p class="panel-sub">Click any column header to sort; darker cells indicate higher intensity</p>
            </div>
          </div>

          <div class="table-scroll">
            <table class="heatmap-table" aria-label="Feature usage heatmap">
              <caption class="sr-only">Feature usage heatmap sorted by {{ sortCol() }} {{ sortDir() }}</caption>
              <thead>
                <tr>
                  @for (col of columns; track col.key) {
                    <th scope="col" [class.num]="col.numeric" [attr.aria-sort]="ariaSortFor(col.key)">
                      <button
                        type="button"
                        class="sort-btn"
                        [class.active]="sortCol() === col.key"
                        (click)="toggleSort(col.key)"
                      >
                        <span>{{ col.label }}</span>
                        <span class="sort-ind" aria-hidden="true">
                          @if (sortCol() === col.key) {
                            {{ sortDir() === 'desc' ? '↓' : '↑' }}
                          }
                        </span>
                      </button>
                    </th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of sortedFeatures(); track row.featureKey) {
                  <tr class="feature-row">
                    <td class="feature-cell">
                      <span class="feature-name">{{ row.label }}</span>
                      <span class="feature-key">{{ row.featureKey }}</span>
                    </td>
                    <td class="num heat-cell tabular-nums" [style.background]="heatColor(row.adoptionPct, 100)">
                      {{ row.adoptionPct }}%
                    </td>
                    <td class="num tabular-nums">{{ row.activeActors }}</td>
                    <td class="num heat-cell tabular-nums" [style.background]="heatColor(row.eventsPerUser, maxEventsPerUser())">
                      {{ row.eventsPerUser }}
                    </td>
                    <td class="num heat-cell tabular-nums" [style.background]="heatColor(row.avgDwellSec, maxAvgDwell())">
                      {{ formatDwell(row.avgDwellSec) }}
                    </td>
                    <td class="num heat-cell tabular-nums" [style.background]="heatColor(row.repeat7dPct, 100)">
                      {{ row.repeat7dPct }}%
                    </td>
                    <td class="num heat-cell tabular-nums" [style.background]="heatColor(row.hiddenGemScore, maxGemScore())">
                      {{ row.hiddenGemScore }}
                    </td>
                    <td class="num tabular-nums">
                      <span
                        class="trend-pill"
                        [class.pos]="row.trendDeltaPct > 0"
                        [class.neg]="row.trendDeltaPct < 0"
                      >
                        {{ formatSignedPct(row.trendDeltaPct) }}
                      </span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        <!-- 4. Settings Usage & Toggle-Churn + Discovery Nudge Funnel -->
        <div class="split-grid">
          <section class="panel" aria-label="Settings Usage and Toggle-Churn Heatmap">
            <div class="panel-head">
              <div>
                <h2>Settings Usage &amp; Toggle-Churn</h2>
                <p class="panel-sub">Non-default adoption and multi-toggle churn (&ge; 25% warning)</p>
              </div>
            </div>

            @if (settingsRows().length === 0) {
              <p class="muted-note">No setting changes recorded in this window.</p>
            } @else {
              <div class="settings-list">
                @for (s of settingsRows(); track s.settingKey) {
                  <article class="setting-row">
                    <div class="setting-top">
                      <div class="setting-id">
                        <span class="setting-key">{{ s.settingKey }}</span>
                        @if (s.defaultValue !== null) {
                          <span class="default-tag">default: {{ s.defaultValue }}</span>
                        }
                      </div>
                      <div class="setting-badges">
                        <span class="meta-count tabular-nums">
                          {{ s.uniqueChangers }} users · {{ s.totalChanges }} changes
                        </span>
                        <span
                          class="churn-badge tabular-nums"
                          [class.churn-warn]="s.toggleChurnPct >= 25"
                        >
                          {{ s.toggleChurnPct }}% churn
                        </span>
                      </div>
                    </div>

                    <div class="progress-wrap">
                      <div class="progress-label">
                        <span>Non-default adoption</span>
                        <span class="tabular-nums">{{ s.nonDefaultPct }}%</span>
                      </div>
                      <div
                        class="progress-track"
                        role="progressbar"
                        aria-valuemin="0"
                        aria-valuemax="100"
                        [attr.aria-valuenow]="clampPct(s.nonDefaultPct)"
                        [attr.aria-label]="s.settingKey + ' non-default adoption'"
                      >
                        <div
                          class="progress-fill"
                          [style.width.%]="clampPct(s.nonDefaultPct)"
                        ></div>
                      </div>
                    </div>

                    @if (s.distribution.length > 0) {
                      <div class="dist-chips">
                        @for (d of s.distribution; track d.value) {
                          <span class="dist-chip" [class.is-default]="d.isDefault">
                            <span>{{ d.value }}</span>
                            <span class="tabular-nums">{{ d.pct }}%</span>
                          </span>
                        }
                      </div>
                    }
                  </article>
                }
              </div>
            }
          </section>

          <section class="panel" aria-label="Discovery Nudge Funnel and Holdout Lift">
            <div class="panel-head">
              <div>
                <h2>Discovery Nudge Funnel &amp; Holdout Lift</h2>
                <p class="panel-sub">Treatment conversion vs holdout baseline</p>
              </div>
            </div>

            <div class="funnel-steps">
              <div class="funnel-step">
                <span class="funnel-lbl">Shown</span>
                <strong class="funnel-val tabular-nums">{{ hm.nudgeSummary.totalShown }}</strong>
                <span class="funnel-sub">Treatment impressions</span>
              </div>
              <span class="material-symbols-rounded funnel-arrow" aria-hidden="true">
                arrow_forward
              </span>
              <div class="funnel-step">
                <span class="funnel-lbl">Clicked</span>
                <strong class="funnel-val tabular-nums">{{ hm.nudgeSummary.totalClicked }}</strong>
                <span class="funnel-sub tabular-nums">{{ hm.nudgeSummary.ctrPct }}% CTR</span>
              </div>
              <span class="material-symbols-rounded funnel-arrow" aria-hidden="true">
                arrow_forward
              </span>
              <div class="funnel-step">
                <span class="funnel-lbl">Converted</span>
                <strong class="funnel-val tabular-nums">{{ hm.nudgeSummary.totalConverted }}</strong>
                <span class="funnel-sub tabular-nums">
                  {{ hm.nudgeSummary.treatmentConversionPct }}% conv
                </span>
              </div>
            </div>

            <div class="lift-box">
              <div class="lift-row">
                <span>Treatment Conversion</span>
                <strong class="tabular-nums">{{ hm.nudgeSummary.treatmentConversionPct }}%</strong>
              </div>
              <div
                class="progress-track"
                role="progressbar"
                aria-valuemin="0"
                aria-valuemax="100"
                [attr.aria-valuenow]="clampPct(hm.nudgeSummary.treatmentConversionPct)"
                aria-label="Treatment conversion rate"
              >
                <div
                  class="progress-fill success-fill"
                  [style.width.%]="clampPct(hm.nudgeSummary.treatmentConversionPct)"
                ></div>
              </div>

              <div class="lift-row">
                <span>Holdout Baseline</span>
                <strong class="tabular-nums">{{ hm.nudgeSummary.holdoutConversionPct }}%</strong>
              </div>
              <div
                class="progress-track"
                role="progressbar"
                aria-valuemin="0"
                aria-valuemax="100"
                [attr.aria-valuenow]="clampPct(hm.nudgeSummary.holdoutConversionPct)"
                aria-label="Holdout baseline conversion rate"
              >
                <div
                  class="progress-fill muted-fill"
                  [style.width.%]="clampPct(hm.nudgeSummary.holdoutConversionPct)"
                ></div>
              </div>

              <div class="lift-footer">
                <span class="muted-inline">
                  Dismissed: <strong class="tabular-nums">{{ hm.nudgeSummary.totalDismissed }}</strong>
                </span>
                <span
                  class="lift-badge tabular-nums"
                  [class.pos]="hm.nudgeSummary.liftPct > 0"
                  [class.neg]="hm.nudgeSummary.liftPct < 0"
                >
                  Lift {{ formatSignedPct(hm.nudgeSummary.liftPct) }}
                </span>
              </div>
            </div>
          </section>
        </div>

        <!-- 5. 7x24 Weekly Activity Heatmap -->
        <section class="panel" aria-label="Weekly Activity Heatmap">
          <div class="panel-head">
            <div>
              <h2>7×24 Weekly Activity Heatmap ({{ gridTzLabel() }})</h2>
              <p class="panel-sub">
                Hourly event density
                @if (recommendedCellSet().size > 0) {
                  · Dashed outline marks recommended maintenance windows
                }
              </p>
            </div>
            <div class="grid-controls">
              <select
                class="grid-select"
                aria-label="Filter activity grid by feature"
                [disabled]="analytics.isLoading() || analytics.isUpdatingGrid()"
                [value]="analytics.activityFeatureKey()"
                (change)="onActivityFeatureSelect($event)"
              >
                @for (opt of activityFeatureOptions; track opt.value) {
                  <option [value]="opt.value">{{ opt.label }}</option>
                }
              </select>
              <div class="hover-readout" aria-live="polite">
                @if (hoveredCell(); as cell) {
                  <span class="tabular-nums">
                    <strong>{{ dayLabel(cell.dow) }}</strong> · {{ formatHour(cell.hour) }}
                    {{ gridTzShortLabel() }} ·
                    <strong>{{ cell.events }}</strong> events ·
                    <strong>{{ cell.uniqueActors }}</strong> actors
                    @if (cell.topFeatureKey) {
                      · Top: <strong>{{ featureLabel(cell.topFeatureKey) }}</strong>
                    }
                    @if (isRecommendedMaintCell(cell.dow, cell.hour)) {
                      · <span class="maint-readout-tag">Recommended Window</span>
                    }
                  </span>
                } @else {
                  <span>Tap, hover, or use arrow keys to inspect an hour.</span>
                }
              </div>
            </div>
          </div>

          <div
            class="activity-scroll"
            [class.grid-updating]="analytics.isUpdatingGrid()"
            [attr.aria-busy]="analytics.isUpdatingGrid()"
          >
            <div
              class="activity-grid"
              #activityGrid
              role="group"
              [attr.aria-label]="'7 by 24 weekly activity heatmap in ' + gridTzLabel()"
            >
              <div class="grid-corner">{{ gridTzShortLabel() }}</div>
              @for (h of hours; track h) {
                <div class="hour-head tabular-nums">{{ formatHourShort(h) }}</div>
              }

              @for (row of activityRows(); track row.dow) {
                <div class="day-label">{{ row.label }}</div>
                @for (cell of row.cells; track cell.hour) {
                  <button
                    type="button"
                    class="activity-cell"
                    [class.maint-cell]="isRecommendedMaintCell(cell.dow, cell.hour)"
                    [style.background]="activityColor(cell.events)"
                    [attr.tabindex]="activityFocusIndex() === row.dow * 24 + cell.hour ? 0 : -1"
                    [attr.title]="cellTooltip(row.label, cell)"
                    [attr.aria-label]="cellTooltip(row.label, cell)"
                    (mouseenter)="hoveredCell.set(cell)"
                    (focus)="focusActivityCell(cell)"
                    (click)="focusActivityCell(cell)"
                    (keydown)="navigateActivityGrid($event, activityGrid, row.dow, cell.hour)"
                    (mouseleave)="leaveActivityCell($event)"
                    (blur)="hoveredCell.set(null)"
                  ></button>
                }
              }
            </div>
          </div>
        </section>

        <!-- 6. AI & Search Quality -->
        @if (analytics.aiSearchQuality(); as ai) {
          <section class="panel ai-quality-panel" aria-label="AI and Search Quality">
            <div class="panel-head">
              <div>
                <div class="ai-title-row">
                  <h2>AI &amp; Search Quality</h2>
                  <span class="ai-window-pill tabular-nums">
                    {{ ai.days }}d · {{ platformLabel(ai.platform) }}
                  </span>
                </div>
                <p class="panel-sub">
                  @if (ai.vectorSearch.totalSearches === 0 && ai.llmCalls.totalCalls === 0) {
                    Vector search retrieval health, click-through rank &amp; LLM expansion performance
                  } @else {
                    Retrieval precision, search friction (zero-results &amp; reformulations), and Gemini LLM latency &amp; token cost
                  }
                </p>
              </div>
              @if (ai.vectorSearch.totalSearches > 0 || ai.llmCalls.totalCalls > 0) {
                <div class="ai-head-stats tabular-nums">
                  <span>
                    Vector p50/p95:
                    <strong>{{ ai.vectorSearch.p50LatencyMs }}ms / {{ ai.vectorSearch.p95LatencyMs }}ms</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Cache Hit: <strong>{{ ai.vectorSearch.cacheHitRatePct }}%</strong>
                  </span>
                </div>
              }
            </div>

            @if (ai.vectorSearch.totalSearches === 0 && ai.llmCalls.totalCalls === 0) {
              <div class="ai-empty">
                <div class="ai-empty-icon" aria-hidden="true">
                  <span class="material-symbols-rounded">search</span>
                </div>
                <div>
                  <strong class="ai-empty-title">No AI or vector search events in this window</strong>
                  <p class="panel-sub">
                    Vector queries (Video, Bible, Sermon Moments) and Gemini query expansions will appear here automatically.
                  </p>
                </div>
              </div>
            } @else {
              <div class="ai-kpi-grid">
                <article class="ai-kpi-card">
                  <span class="kpi-label">Zero-Result Rate</span>
                  <span
                    [class]="
                      'ai-kpi-val tabular-nums tone-' +
                      toneClass(ai.vectorSearch.zeroResultRatePct, 8, 15)
                    "
                  >
                    {{ ai.vectorSearch.zeroResultRatePct }}%
                  </span>
                  <span class="kpi-meta tabular-nums">
                    {{ formatInt(ai.vectorSearch.zeroResultCount) }} /
                    {{ formatInt(ai.vectorSearch.totalSearches) }}
                  </span>
                </article>

                <article class="ai-kpi-card">
                  <span class="kpi-label">Vector CTR</span>
                  <span class="ai-kpi-val tabular-nums">{{ ai.vectorSearch.ctrPct }}%</span>
                  <span class="kpi-meta tabular-nums">
                    Avg click rank
                    {{
                      ai.vectorSearch.avgClickedRank !== null
                        ? '#' + ai.vectorSearch.avgClickedRank
                        : '—'
                    }}
                  </span>
                </article>

                <article class="ai-kpi-card">
                  <span class="kpi-label">Reformulation Rate</span>
                  <span
                    [class]="
                      'ai-kpi-val tabular-nums tone-' +
                      toneClass(ai.vectorSearch.reformulationRatePct, 12, 20)
                    "
                  >
                    {{ ai.vectorSearch.reformulationRatePct }}%
                  </span>
                  <span class="kpi-meta tabular-nums">
                    {{ formatInt(ai.vectorSearch.reformulationCount) }} retries &lt;30s
                  </span>
                </article>

                <article class="ai-kpi-card">
                  <span class="kpi-label">LLM p95 Latency</span>
                  <span class="ai-kpi-val tabular-nums">{{ ai.llmCalls.p95LatencyMs }}ms</span>
                  <span class="kpi-meta tabular-nums">
                    p50 {{ ai.llmCalls.p50LatencyMs }}ms · avg {{ ai.llmCalls.avgLatencyMs }}ms
                  </span>
                </article>

                <article class="ai-kpi-card">
                  <span class="kpi-label">LLM Error Rate</span>
                  <span
                    [class]="
                      'ai-kpi-val tabular-nums tone-' +
                      toneClass(ai.llmCalls.errorRatePct, 4, 10)
                    "
                  >
                    {{ ai.llmCalls.errorRatePct }}%
                  </span>
                  <span class="kpi-meta tabular-nums">
                    Fallback {{ ai.llmCalls.fallbackRatePct }}%
                  </span>
                </article>

                <article class="ai-kpi-card">
                  <span class="kpi-label">LLM Tokens</span>
                  <span class="ai-kpi-val tabular-nums">
                    {{ formatTokens(ai.llmCalls.totalTokens) }}
                  </span>
                  <span class="kpi-meta tabular-nums">
                    Cache {{ ai.llmCalls.cacheHitRatePct }}% · Enriched
                    {{ ai.llmCalls.queryChangedRatePct }}%
                  </span>
                </article>
              </div>

              <div class="ai-tables-grid">
                <div class="ai-table-card">
                  <div class="ai-table-head">
                    <h3>Vector Search by Source</h3>
                    <span class="ai-table-meta tabular-nums">
                      Avg score {{ formatScore(ai.vectorSearch.avgTopScore) }}
                    </span>
                  </div>
                  @if (ai.vectorSearch.bySource.length === 0) {
                    <p class="ai-table-empty">No vector search sources recorded.</p>
                  } @else {
                    <div class="table-scroll">
                      <table class="ai-table" aria-label="Vector search metrics by source">
                        <caption class="sr-only">Vector search retrieval metrics grouped by source</caption>
                        <thead>
                          <tr>
                            <th scope="col">Source</th>
                            <th scope="col" class="num">Searches</th>
                            <th scope="col" class="num">Zero-Res</th>
                            <th scope="col" class="num">Degraded</th>
                            <th scope="col" class="num">Avg Lat</th>
                            <th scope="col" class="num">Top Score</th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (s of ai.vectorSearch.bySource; track s.source) {
                            <tr class="vector-source-row">
                              <td>
                                <div class="ai-source-name">{{ s.label }}</div>
                                <div class="ai-source-ns">{{ s.namespace }}</div>
                              </td>
                              <td class="num tabular-nums ai-strong">
                                {{ formatInt(s.searches) }}
                              </td>
                              <td class="num">
                                <span
                                  [class]="
                                    'tone-badge tabular-nums tone-' +
                                    toneClass(s.zeroResultRatePct, 8, 15)
                                  "
                                >
                                  {{ s.zeroResultRatePct.toFixed(1) }}%
                                </span>
                              </td>
                              <td class="num">
                                <span
                                  [class]="
                                    'tone-badge tabular-nums tone-' +
                                    toneClass(s.degradedRatePct, 2, 5)
                                  "
                                >
                                  {{ s.degradedRatePct.toFixed(1) }}%
                                </span>
                              </td>
                              <td class="num tabular-nums">{{ s.avgLatencyMs }}ms</td>
                              <td class="num">
                                @if (s.avgTopScore !== null) {
                                  <div class="score-wrap">
                                    <div
                                      class="score-track"
                                      role="progressbar"
                                      aria-valuemin="0"
                                      aria-valuemax="100"
                                      [attr.aria-valuenow]="Math.round(clampPct(s.avgTopScore * 100))"
                                      [attr.aria-label]="s.label + ' average top score'"
                                    >
                                      <div
                                        [class]="'score-fill tone-' + scoreTone(s.avgTopScore)"
                                        [style.width.%]="clampPct(s.avgTopScore * 100)"
                                      ></div>
                                    </div>
                                    <span class="tabular-nums ai-strong">
                                      {{ formatScore(s.avgTopScore) }}
                                    </span>
                                  </div>
                                } @else {
                                  <span class="muted-inline">—</span>
                                }
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                </div>

                <div class="ai-table-card">
                  <div class="ai-table-head">
                    <h3>LLM Calls by Model</h3>
                    <span class="ai-table-meta tabular-nums">
                      {{ formatInt(ai.llmCalls.totalCalls) }} calls ·
                      {{ ai.llmCalls.successRatePct }}% ok
                    </span>
                  </div>
                  @if (ai.llmCalls.byModel.length === 0) {
                    <p class="ai-table-empty">No LLM model calls recorded.</p>
                  } @else {
                    <div class="table-scroll">
                      <table class="ai-table" aria-label="LLM calls by model">
                        <caption class="sr-only">LLM call volume, success rate, latency, and token usage by model</caption>
                        <thead>
                          <tr>
                            <th scope="col">Model</th>
                            <th scope="col" class="num">Calls</th>
                            <th scope="col" class="num">Success</th>
                            <th scope="col" class="num">Avg / p95</th>
                            <th scope="col" class="num">Tokens</th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (m of ai.llmCalls.byModel; track m.model) {
                            <tr class="llm-model-row">
                              <td>
                                <span class="ai-model-name">{{ m.model }}</span>
                              </td>
                              <td class="num tabular-nums ai-strong">{{ formatInt(m.calls) }}</td>
                              <td class="num">
                                <span
                                  [class]="
                                    'tone-badge tabular-nums tone-' +
                                    successTone(m.successRatePct)
                                  "
                                >
                                  {{ m.successRatePct }}%
                                </span>
                              </td>
                              <td class="num tabular-nums">
                                {{ m.avgLatencyMs }} / {{ m.p95LatencyMs }}ms
                              </td>
                              <td class="num tabular-nums ai-strong">
                                {{ formatTokens(m.totalTokens) }}
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                </div>
              </div>
            }
          </section>
        }
      }
    </div>
  `,
  styles: [
    `
      .analytics-page {
        min-width: 0;
        padding-top: var(--space-5);
        padding-bottom: var(--space-10);
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }

      .console-nav {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        padding: var(--space-1);
        width: fit-content;
        max-width: 100%;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-pill);
        overflow-x: auto;
      }

      .console-link {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        padding: var(--space-1) var(--space-3);
        border-radius: var(--radius-pill);
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface-muted);
        text-decoration: none;
        white-space: nowrap;
        transition:
          background-color var(--dur-instant) var(--ease-standard),
          color var(--dur-instant) var(--ease-standard);
      }

      .console-link .material-symbols-rounded {
        font-size: var(--icon-sm);
      }

      @media (hover: hover) {
        .console-link:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }
      }

      .console-link:active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .console-link.active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .console-link:focus-visible,
      .sort-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .refresh-progress {
        width: 100%;
      }

      .state-actions {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .analytics-skeleton {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }

      .skeleton-kpi {
        gap: var(--space-2);
      }

      .skeleton-panel {
        gap: var(--space-3);
      }

      .updated-meta {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
      }

      .page-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-4);
        flex-wrap: wrap;
      }

      .eyebrow {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--accent-text);
        margin-bottom: var(--space-1);
      }

      .eyebrow .material-symbols-rounded {
        font-size: var(--icon-sm);
      }

      .title-block h1 {
        margin: 0;
        font-size: var(--text-headline-lg);
        font-weight: 700;
        letter-spacing: -0.02em;
      }

      .subtitle {
        margin: var(--space-1) 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .actions-bar {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .filter-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        flex-wrap: wrap;
        padding: var(--space-3) var(--space-4);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
      }

      .filter-group {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .filter-label {
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface-muted);
        margin-right: var(--space-1);
      }

      @media (hover: hover) {
        .analytics-page .pill-chip:hover:not(:disabled):not(.active) {
          background-color: var(--surface-hover);
        }
      }

      .analytics-page .pill-chip:active:not(:disabled) {
        background-color: var(--surface-hover);
        transform: scale(0.98);
      }

      .analytics-page .pill-chip.active,
      .analytics-page .pill-chip[aria-pressed='true'] {
        color: var(--accent-text);
      }

      .analytics-page .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .analytics-page .pill-chip:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .state-card {
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--space-3);
        flex-wrap: wrap;
        padding: var(--space-5);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
      }

      .error-card {
        background-color: var(--error-soft);
        border-color: var(--error);
      }

      .state-icon {
        font-size: var(--icon-xl);
        color: var(--on-surface-muted);
      }

      .error-card .state-icon {
        color: var(--error);
      }

      .state-copy {
        flex: 1 1 180px;
        min-width: 0;
      }

      .state-copy p {
        margin: var(--space-1) 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .kpi-strip {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
        gap: var(--space-3);
      }

      .kpi-card {
        min-width: 0;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-1);
        padding: var(--space-3) var(--space-4);
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }

      .kpi-label {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        font-weight: 500;
      }

      .kpi-value {
        font-size: var(--text-headline-md);
        font-weight: 700;
        color: var(--on-surface);
      }

      .kpi-title {
        font-size: var(--text-title-md);
        line-height: 1.3;
      }

      .kpi-meta {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
      }

      .panel {
        min-width: 0;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-1);
        padding: var(--space-4);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .panel-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-3);
        flex-wrap: wrap;
      }

      .panel-head h2 {
        margin: 0;
        font-size: var(--text-title-md);
        font-weight: 700;
      }

      .panel-sub,
      .muted-note {
        margin: var(--space-0-5) 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .gems-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
        gap: var(--space-3);
      }

      .gem-card {
        min-width: 0;
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: var(--space-3);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .gem-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-2);
      }

      .gem-name {
        margin: 0;
        font-size: var(--text-title-sm);
        font-weight: 700;
      }

      .gem-key {
        font-family: var(--font-mono);
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
      }

      .gem-badge {
        padding: var(--space-0-5) var(--space-2);
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: var(--text-label-sm);
        font-weight: 700;
        white-space: nowrap;
      }

      .gem-metrics {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: var(--space-2);
      }

      .gem-stat {
        display: flex;
        flex-direction: column;
      }

      .gem-stat-lbl {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
      }

      .gem-stat-val {
        font-size: var(--text-title-sm);
        font-weight: 600;
      }

      .table-scroll,
      .activity-scroll {
        overflow-x: auto;
      }

      .heatmap-table {
        width: 100%;
        border-collapse: collapse;
        font-size: var(--text-body-sm);
        min-width: 680px;
      }

      .heatmap-table thead th {
        background-color: var(--surface-variant);
      }

      @media (hover: hover) {
        .heatmap-table tbody tr.feature-row:hover {
          background-color: var(--surface-hover);
        }
      }

      .heatmap-table th,
      .heatmap-table td {
        padding: var(--space-2) var(--space-3);
        border-bottom: var(--border-hairline) solid var(--surface-border);
        text-align: left;
      }

      .heatmap-table th.num,
      .heatmap-table td.num {
        text-align: right;
      }

      .sort-btn {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .sort-btn.active {
        color: var(--accent-text);
      }

      .sort-btn:active {
        opacity: 0.78;
      }

      .feature-cell {
        display: flex;
        flex-direction: column;
      }

      .feature-name {
        font-weight: 600;
      }

      .feature-key {
        font-family: var(--font-mono);
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
      }

      .heat-cell {
        font-weight: 600;
        border-radius: var(--radius-xs);
      }

      .trend-pill {
        display: inline-block;
        padding: var(--space-0-5) var(--space-2);
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
        font-size: var(--text-label-sm);
        font-weight: 600;
      }

      .pos,
      .trend-pill.pos {
        color: var(--success);
      }

      .trend-pill.pos {
        background-color: var(--success-soft);
      }

      .neg,
      .trend-pill.neg {
        color: var(--error);
      }

      .trend-pill.neg {
        background-color: var(--error-soft);
      }

      .split-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
        gap: var(--space-4);
        align-items: start;
      }

      .settings-list {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .setting-row {
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: var(--space-3);
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .setting-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .setting-id,
      .setting-badges {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .setting-key {
        font-family: var(--font-mono);
        font-size: var(--text-body-sm);
        font-weight: 600;
      }

      .default-tag,
      .meta-count,
      .muted-inline {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
      }

      .churn-badge {
        padding: var(--space-0-5) var(--space-2);
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        font-size: var(--text-label-sm);
        font-weight: 700;
      }

      .churn-badge.churn-warn {
        background-color: var(--warning-soft);
        border-color: var(--warning);
        color: var(--warning);
      }

      .progress-wrap {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }

      .progress-label,
      .lift-row {
        display: flex;
        justify-content: space-between;
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
      }

      .progress-track {
        height: 8px;
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        overflow: hidden;
      }

      .progress-fill {
        height: 100%;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
      }

      .success-fill {
        background-color: var(--success);
      }

      .muted-fill {
        background-color: var(--on-surface-muted);
      }

      .dist-chips {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);
      }

      .dist-chip {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        padding: var(--space-0-5) var(--space-2);
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        font-size: var(--text-label-sm);
      }

      .dist-chip.is-default {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      .funnel-steps {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .funnel-step {
        flex: 1 1 90px;
        min-width: 0;
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: var(--space-3);
        display: flex;
        flex-direction: column;
        gap: var(--space-0-5);
      }

      .funnel-lbl,
      .funnel-sub {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
      }

      .funnel-val {
        font-size: var(--text-headline-md);
      }

      .funnel-arrow {
        font-size: var(--icon-md);
        color: var(--on-surface-muted);
      }

      .lift-box {
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: var(--space-3);
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .lift-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--space-2);
        padding-top: var(--space-1);
      }

      .lift-badge {
        padding: var(--space-0-5) var(--space-2);
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        font-size: var(--text-label-md);
        font-weight: 700;
      }

      .lift-badge.pos {
        background-color: var(--success-soft);
        color: var(--success);
      }

      .lift-badge.neg {
        background-color: var(--error-soft);
        color: var(--error);
      }

      .hover-readout {
        max-width: 100%;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: var(--space-1) var(--space-3);
      }

      @media (min-width: 600px) {
        .hover-readout {
          border-radius: var(--radius-pill);
        }
      }

      .grid-controls {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        flex-wrap: wrap;
        max-width: 100%;
      }

      .grid-select {
        max-width: 100%;
        height: var(--control-sm);
        padding: 0 var(--space-3);
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .grid-select:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
        border-color: var(--accent);
      }

      .grid-select:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .activity-scroll.grid-updating {
        opacity: 0.72;
      }

      .maint-readout-tag {
        color: var(--success);
        font-weight: 700;
      }

      .activity-grid {
        display: grid;
        grid-template-columns: 42px repeat(24, minmax(12px, 1fr));
        gap: 3px;
        min-width: 480px;
        align-items: center;
      }

      .grid-corner,
      .hour-head,
      .day-label {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
      }

      .hour-head {
        text-align: center;
      }

      .day-label {
        font-weight: 600;
      }

      .activity-cell {
        height: 22px;
        border-radius: var(--radius-xs);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        transition: border-color var(--dur-instant) var(--ease-standard);
      }

      .activity-cell.maint-cell {
        outline: 1.5px dashed var(--success);
        outline-offset: -1px;
      }

      @media (hover: hover) {
        .activity-cell:hover {
          border-color: var(--accent);
        }
      }

      .activity-cell:active {
        border-color: var(--accent);
      }

      .activity-cell:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 1px;
        position: relative;
        z-index: var(--z-raise);
      }

      @media (pointer: coarse) {
        .console-link,
        .filter-bar .pill-chip,
        .state-actions .pill-chip,
        .sort-btn,
        .grid-select {
          min-height: 44px;
        }
      }

      .ai-title-row,
      .ai-head-stats {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .ai-head-stats {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
      }

      .ai-head-stats strong {
        color: var(--on-surface);
      }

      .ai-window-pill,
      .tone-badge {
        display: inline-flex;
        align-items: center;
        padding: var(--space-0-5) var(--space-2);
        border-radius: var(--radius-pill);
        font-size: var(--text-label-md);
        font-weight: 600;
        white-space: nowrap;
      }

      .ai-window-pill {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .ai-empty {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        flex-wrap: wrap;
        padding: var(--space-2) 0;
      }

      .ai-empty-icon {
        width: 40px;
        height: 40px;
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .ai-empty-title {
        font-size: var(--text-body-md);
        font-weight: 700;
      }

      .ai-kpi-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-2);
      }

      @media (min-width: 600px) {
        .ai-kpi-grid {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }
      }

      @media (min-width: 1040px) {
        .ai-kpi-grid {
          grid-template-columns: repeat(6, minmax(0, 1fr));
        }
      }

      .ai-kpi-card,
      .ai-table-card {
        min-width: 0;
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
      }

      .ai-kpi-card {
        padding: var(--space-3) var(--space-4);
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }

      .ai-kpi-val {
        font-size: var(--text-headline-md);
        font-weight: 700;
        color: var(--on-surface);
      }

      .ai-tables-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-3);
        align-items: start;
      }

      @media (min-width: 1040px) {
        .ai-tables-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      .ai-table-card {
        overflow: hidden;
      }

      .ai-table-head {
        padding: var(--space-3) var(--space-4);
        border-bottom: var(--border-hairline) solid var(--surface-border);
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: var(--space-2);
        flex-wrap: wrap;
      }

      .ai-table-head h3 {
        margin: 0;
        font-size: var(--text-body-sm);
        font-weight: 700;
      }

      .ai-table-meta,
      .ai-source-ns {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
      }

      .ai-table-empty {
        margin: 0;
        padding: var(--space-4);
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .ai-table {
        width: 100%;
        border-collapse: collapse;
        font-size: var(--text-body-sm);
        min-width: 440px;
      }

      .ai-table th {
        text-align: left;
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface-muted);
        background-color: var(--surface);
        padding: var(--space-2) var(--space-3);
        border-bottom: var(--border-hairline) solid var(--surface-border);
        white-space: nowrap;
      }

      .ai-table td {
        padding: var(--space-2) var(--space-3);
        border-bottom: var(--border-hairline) solid var(--surface-border);
        vertical-align: middle;
      }

      @media (hover: hover) {
        .ai-table tbody tr:hover {
          background-color: var(--surface-hover);
        }
      }

      .ai-table th.num,
      .ai-table td.num {
        text-align: right;
      }

      .ai-table tbody tr:last-child td {
        border-bottom: none;
      }

      .ai-source-name,
      .ai-strong {
        font-weight: 600;
      }

      .ai-model-name {
        font-family: var(--font-mono);
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .tone-ok {
        color: var(--success);
      }

      .tone-warn {
        color: var(--warning);
      }

      .tone-err {
        color: var(--error);
      }

      .tone-badge.tone-ok {
        background-color: var(--success-soft);
      }

      .tone-badge.tone-warn {
        background-color: var(--warning-soft);
      }

      .tone-badge.tone-err {
        background-color: var(--error-soft);
      }

      .score-wrap {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        justify-content: flex-end;
      }

      .score-track {
        width: 52px;
        height: 6px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-border);
        overflow: hidden;
      }

      .score-fill {
        height: 100%;
        border-radius: var(--radius-pill);
      }

      .score-fill.tone-ok {
        background-color: var(--success);
      }

      .score-fill.tone-warn {
        background-color: var(--warning);
      }

      .score-fill.tone-err {
        background-color: var(--error);
      }
    `,
  ],
})
export class AdminAnalyticsComponent implements OnInit {
  readonly analytics = inject(AdminAnalyticsService);

  readonly dayOptions = [7, 14, 30, 90] as const;
  readonly skeletonKpis = [0, 1, 2, 3, 4] as const;
  protected readonly Math = Math;
  readonly activityFeatureOptions: readonly { value: string; label: string }[] = [
    { value: 'all', label: 'All Features' },
    { value: 'bible_reader', label: 'Bible Reader' },
    { value: 'bible_study', label: 'Bible Study' },
    { value: 'video_feed', label: 'Video Feed' },
    { value: 'video_player', label: 'Video Watch' },
    { value: 'shorts', label: 'Shorts' },
    { value: 'audio_sermons', label: 'Audio Sermons' },
    { value: 'books', label: 'Books' },
    { value: 'songs', label: 'Songs' },
    { value: 'words_feed', label: 'Daily Words' },
    { value: 'sermon_rag', label: 'Ask Sermons AI' },
  ];

  readonly columns: readonly { key: SortColumn; label: string; numeric: boolean }[] = [
    { key: 'label', label: 'Feature', numeric: false },
    { key: 'adoptionPct', label: 'Adoption %', numeric: true },
    { key: 'activeActors', label: 'Active Users', numeric: true },
    { key: 'eventsPerUser', label: 'Events/User', numeric: true },
    { key: 'avgDwellSec', label: 'Avg Dwell', numeric: true },
    { key: 'repeat7dPct', label: '7d Repeat %', numeric: true },
    { key: 'hiddenGemScore', label: 'Gem Score', numeric: true },
    { key: 'trendDeltaPct', label: 'Trend', numeric: true },
  ];

  readonly hours = HOURS;
  readonly sortCol = signal<SortColumn>('adoptionPct');
  readonly sortDir = signal<'asc' | 'desc'>('desc');
  readonly hoveredCell = signal<ActivityGridCell | null>(null);
  readonly activityFocusIndex = signal(0);

  readonly lastUpdatedLabel = computed<string | null>(() => {
    const raw = this.analytics.heatmap()?.generatedAt;
    if (!raw) return null;
    const date = new Date(raw);
    if (!Number.isFinite(date.getTime())) return null;
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    }) + ' UTC';
  });

  readonly isEmpty = computed(() => {
    const hm = this.analytics.heatmap();
    if (!hm) return true;
    const ai = this.analytics.aiSearchQuality();
    const hasAi =
      ai !== null && (ai.vectorSearch.totalSearches > 0 || ai.llmCalls.totalCalls > 0);
    const ut = this.analytics.usageTrends();
    const hasTrends =
      ut !== null &&
      (ut.summary.totalSessions > 0 ||
        ut.summary.avgDau > 0 ||
        ut.dailySeries.some((d) => d.events > 0));
    return hm.totalEvents === 0 && hm.features.length === 0 && !hasAi && !hasTrends;
  });

  readonly spotlightGems = computed(() =>
    (this.analytics.hiddenGems()?.gems ?? []).slice(0, 3),
  );

  readonly topGem = computed(() => this.spotlightGems()[0] ?? null);

  readonly settingsRows = computed(() => this.analytics.settings()?.settings ?? []);

  readonly maxEventsPerUser = computed(() =>
    Math.max(1, ...(this.analytics.heatmap()?.features.map((f) => f.eventsPerUser) ?? [1])),
  );

  readonly maxAvgDwell = computed(() =>
    Math.max(1, ...(this.analytics.heatmap()?.features.map((f) => f.avgDwellSec) ?? [1])),
  );

  readonly maxGemScore = computed(() =>
    Math.max(1, ...(this.analytics.heatmap()?.features.map((f) => f.hiddenGemScore) ?? [1])),
  );

  readonly sortedFeatures = computed<FeatureHeatmapRow[]>(() => {
    const rows = [...(this.analytics.heatmap()?.features ?? [])];
    const col = this.sortCol();
    const dir = this.sortDir() === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      if (col === 'label') {
        return a.label.localeCompare(b.label) * dir;
      }
      return (a[col] - b[col]) * dir;
    });
    return rows;
  });

  readonly activityRows = computed(() => {
    const grid = this.analytics.activityGrid();
    const map = new Map<string, ActivityGridCell>();
    for (const c of grid?.cells ?? []) {
      map.set(`${c.dow}-${c.hour}`, c);
    }
    return DAY_LABELS.map((label, dow) => ({
      dow,
      label,
      cells: HOURS.map(
        (hour) => map.get(`${dow}-${hour}`) ?? { dow, hour, events: 0, uniqueActors: 0 },
      ),
    }));
  });

  readonly recommendedCellSet = computed<Set<string>>(() => {
    const set = new Set<string>();
    if (this.analytics.timeMode() === 'user_local') return set;
    const windows = this.analytics.usageTrends()?.maintenanceWindows.recommended ?? [];
    for (const w of windows) {
      set.add(`${w.dow}-${w.startHour}`);
      const nextHour = (w.startHour + 1) % 24;
      const nextDow = w.startHour === 23 ? (w.dow + 1) % 7 : w.dow;
      set.add(`${nextDow}-${nextHour}`);
    }
    return set;
  });

  readonly gridTzLabel = computed(() => {
    const mode = this.analytics.timeMode();
    if (mode === 'utc') return 'UTC';
    if (mode === 'user_local') return 'User Local Time';
    return formatTzOffsetLabel(this.analytics.getLocalTzOffsetMinutes());
  });

  readonly gridTzShortLabel = computed(() => {
    const mode = this.analytics.timeMode();
    if (mode === 'utc') return 'UTC';
    if (mode === 'user_local') return 'Local';
    return formatTzOffsetLabel(this.analytics.getLocalTzOffsetMinutes());
  });

  ngOnInit(): void {
    this.analytics.loadAll();
  }

  selectDays(days: number): void {
    this.analytics.loadAll(days, undefined);
  }

  selectTimeMode(mode: AdminTimeMode): void {
    this.analytics.setTimeMode(mode);
  }

  focusActivityCell(cell: ActivityGridCell): void {
    this.activityFocusIndex.set(cell.dow * 24 + cell.hour);
    this.hoveredCell.set(cell);
  }

  leaveActivityCell(event: MouseEvent): void {
    if (!(event.currentTarget as HTMLButtonElement).matches(':focus')) {
      this.hoveredCell.set(null);
    }
  }

  navigateActivityGrid(event: KeyboardEvent, grid: HTMLElement, day: number, hour: number): void {
    let nextDay = day;
    let nextHour = hour;
    switch (event.key) {
      case 'ArrowLeft':
        nextHour = Math.max(0, hour - 1);
        break;
      case 'ArrowRight':
        nextHour = Math.min(23, hour + 1);
        break;
      case 'ArrowUp':
        nextDay = Math.max(0, day - 1);
        break;
      case 'ArrowDown':
        nextDay = Math.min(6, day + 1);
        break;
      case 'Home':
        nextHour = 0;
        break;
      case 'End':
        nextHour = 23;
        break;
      default:
        return;
    }
    event.preventDefault();
    grid.querySelectorAll<HTMLButtonElement>('.activity-cell')[nextDay * 24 + nextHour]?.focus();
  }

  onActivityFeatureSelect(event: Event): void {
    const target = event.target as HTMLSelectElement | null;
    this.analytics.setActivityFeatureKey(target?.value ?? 'all');
  }

  isRecommendedMaintCell(dow: number, hour: number): boolean {
    return this.recommendedCellSet().has(`${dow}-${hour}`);
  }

  featureLabel(featureKey: string): string {
    return featureDisplayLabel(featureKey);
  }

  cellTooltip(dayName: string, cell: ActivityGridCell): string {
    const base = `${dayName} ${this.formatHour(cell.hour)} ${this.gridTzShortLabel()}: ${cell.events} events, ${cell.uniqueActors} unique actors`;
    const topPart = cell.topFeatureKey
      ? `, Top: ${this.featureLabel(cell.topFeatureKey)} (${cell.topFeatureKey})`
      : '';
    const maintPart = this.isRecommendedMaintCell(cell.dow, cell.hour)
      ? ' [Recommended Maintenance Window]'
      : '';
    return `${base}${topPart}${maintPart}`;
  }

  ariaSortFor(col: SortColumn): 'ascending' | 'descending' | 'none' {
    if (this.sortCol() !== col) return 'none';
    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }

  toggleSort(col: SortColumn): void {
    if (this.sortCol() === col) {
      this.sortDir.update((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      this.sortCol.set(col);
      this.sortDir.set(col === 'label' ? 'asc' : 'desc');
    }
  }

  heatColor(value: number, max: number): string {
    if (value <= 0 || max <= 0) return 'transparent';
    const pct = Math.min(52, Math.max(6, Math.round((value / max) * 52)));
    return `color-mix(in srgb, var(--accent) ${pct}%, transparent)`;
  }

  activityColor(events: number): string {
    const max = this.analytics.activityGrid()?.maxEvents ?? 0;
    if (events <= 0 || max <= 0) return 'var(--surface-variant)';
    const pct = Math.min(88, Math.max(14, Math.round((events / max) * 88)));
    return `color-mix(in srgb, var(--accent) ${pct}%, transparent)`;
  }

  clampPct(val: number): number {
    if (!Number.isFinite(val)) return 0;
    return Math.min(100, Math.max(0, val));
  }

  formatInt(value: number): string {
    if (!Number.isFinite(value)) return '0';
    return Math.round(value).toLocaleString('en-US');
  }

  formatTokens(tokens: number): string {
    if (!Number.isFinite(tokens) || tokens <= 0) return '0';
    if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
    if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`;
    return String(Math.round(tokens));
  }

  formatScore(score: number | null): string {
    if (score === null || !Number.isFinite(score)) return '—';
    return score.toFixed(2);
  }

  toneClass(value: number, warnAt: number, errAt: number): 'ok' | 'warn' | 'err' {
    if (value >= errAt) return 'err';
    if (value >= warnAt) return 'warn';
    return 'ok';
  }

  scoreTone(score: number): 'ok' | 'warn' | 'err' {
    if (score >= 0.8) return 'ok';
    if (score >= 0.7) return 'warn';
    return 'err';
  }

  successTone(ratePct: number): 'ok' | 'warn' | 'err' {
    if (ratePct < 90) return 'err';
    if (ratePct < 96) return 'warn';
    return 'ok';
  }

  formatDwell(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
    if (seconds < 60) return `${Math.round(seconds)}s`;
    const mins = Math.floor(seconds / 60);
    const rem = Math.round(seconds % 60);
    return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  }

  formatSignedPct(val: number): string {
    if (val > 0) return `+${val}%`;
    return `${val}%`;
  }

  platformLabel(platform: string): string {
    if (platform === 'android') return 'Android';
    if (platform === 'backend') return 'Backend';
    if (platform === 'desktop') return 'Desktop';
    return platform;
  }

  dayLabel(dow: number): string {
    return DAY_LABELS[dow] ?? '';
  }

  formatHour(hour: number): string {
    return `${String(hour).padStart(2, '0')}:00`;
  }

  formatHourShort(hour: number): string {
    return String(hour).padStart(2, '0');
  }
}
