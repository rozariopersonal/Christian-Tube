import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaSkeletonComponent } from '../../../shared/ui/feedback/ca-skeleton.component';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';
import {
  AdminTimeMode,
  DaypartKey,
  UsageTrendsResponse,
} from '../models/admin-analytics.model';
import {
  TrendChartBar,
  buildTrendChartModel,
  clampPct,
  daypartShortLabel,
  formatDurationSec,
  formatInt,
  formatSignedPct,
  formatStat,
  formatTzOffsetLabel,
  hasObservedTraffic,
  maintenanceRiskTone,
  pulseBadgeText,
  pulseComparisonText,
  pulseTone,
} from './usage-trends-chart.helper';

const TIME_MODES: readonly { value: AdminTimeMode; label: string }[] = [
  { value: 'ops', label: 'Ops Time (Local TZ)' },
  { value: 'utc', label: 'UTC' },
  { value: 'user_local', label: 'User Local Time' },
];

const PLATFORM_LABELS: Readonly<Record<string, string>> = {
  android: 'Android',
  backend: 'Backend',
};

@Component({
  selector: 'app-usage-trends-panel',
  standalone: true,
  imports: [CaEmptyStateComponent, CaSkeletonComponent, CaChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './usage-trends-panel.component.css',
  template: `
    <section class="ut-root" aria-label="Usage Trends and Release Operations">
      <!-- (a) Section Header + Time Basis Toggle -->
      <header class="ut-section-header">
        <div>
          <h2 class="ut-section-title">Usage Trends &amp; Release Operations</h2>
          <p class="ut-section-sub">{{ sectionSubtitle() }}</p>
        </div>

        <div class="ut-chip-row" role="group" aria-label="Time basis">
          @for (mode of timeModes; track mode.value) {
            <ca-chip
              variant="filter"
              size="sm"
              [label]="mode.label"
              [disabled]="loading() || updating()"
              [selected]="timeMode() === mode.value"
              [attr.data-time-mode]="mode.value"
              (clicked)="selectTimeMode(mode.value)"
            />
          }
        </div>
      </header>

      @if (loading() && !data()) {
        <div class="ut-state-card ut-skeleton-card" role="status" aria-busy="true">
          <span class="sr-only">Loading usage trends &amp; release operations... Computing maintenance windows, DAU trends, and release adoption.</span>
          <div class="ut-skeleton-stack" aria-hidden="true">
            <ca-skeleton width="38%" height="18px" />
            <ca-skeleton width="100%" height="52px" />
            <div class="ut-grid-4">
              @for (i of skeletonKpis; track i) {
                <div class="ut-kpi-card">
                  <ca-skeleton width="55%" height="12px" />
                  <ca-skeleton width="45%" height="26px" />
                  <ca-skeleton width="70%" height="10px" />
                </div>
              }
            </div>
          </div>
        </div>
      } @else if (!data()) {
        <ca-empty-state
          class="ut-empty-card"
          icon="schedule"
          title="Usage trends unavailable"
          description="No time-series or release operations data could be loaded for this window."
        />
      } @else if (isTrendsEmpty()) {
        <ca-empty-state
          class="ut-empty-card"
          icon="analytics"
          title="No usage trend data yet"
          description="Usage trends, maintenance windows, and version adoption will appear here once analytics are recorded for this window."
        />
      } @else if (data(); as u) {
        <!-- (b) Observed Traffic & Maintenance Windows -->
        <article
          class="ut-panel ut-readiness-panel"
          [class.is-updating]="updating()"
          [attr.aria-busy]="updating()"
          aria-label="Observed Traffic and Maintenance Windows"
        >
          <div class="ut-panel-head">
            <div>
              <h3 class="ut-panel-title">Observed Traffic &amp; Maintenance Windows</h3>
              <p class="ut-panel-sub">
                Historical 2-hour traffic patterns over {{ u.days }} days. Not a deployment safety check.
              </p>
            </div>
            <span
              class="ut-pill"
              [class.ut-pill-muted]="pulseTone(u.summary.livePulse) === 'muted'"
              [class.ut-pill-info]="pulseTone(u.summary.livePulse) === 'info'"
              [class.ut-pill-warn]="pulseTone(u.summary.livePulse) === 'warn'"
              [class.ut-pill-err]="pulseTone(u.summary.livePulse) === 'err'"
              data-testid="live-pulse-badge"
            >
              {{ pulseBadgeText(u.summary.livePulse) }}
            </span>
          </div>

          <div
            class="ut-pulse-banner"
            [class.tone-info]="pulseTone(u.summary.livePulse) === 'info'"
            [class.tone-warn]="pulseTone(u.summary.livePulse) === 'warn'"
            [class.tone-err]="pulseTone(u.summary.livePulse) === 'err'"
          >
            <div class="ut-pulse-left">
              <span class="ut-pulse-dot" aria-hidden="true"></span>
              <div>
                @if (hasObservedTraffic(u.summary.livePulse)) {
                  <div class="ut-pulse-title">
                    {{ formatInt(u.summary.livePulse.activeActorsLast15m) }} active in the last 15 minutes
                  </div>
                  <div class="ut-pulse-desc">
                    Typical for this 15-minute period:
                    {{ formatStat(u.summary.livePulse.typicalActorsForSlot) }} active
                  </div>
                } @else {
                  <div class="ut-pulse-desc">Recent Android traffic cannot be estimated reliably.</div>
                }
              </div>
            </div>
            @if (pulseComparisonText(u.summary.livePulse); as comparison) {
              <span class="ut-pill ut-pill-muted tabular-nums">{{ comparison }}</span>
            }
          </div>

          @if (u.maintenanceWindows.recommended.length === 0) {
            <p class="ut-muted-note">
              No quiet maintenance windows identified yet — waiting for multi-hour traffic history.
            </p>
          } @else {
            <div class="ut-grid-3">
              @for (w of u.maintenanceWindows.recommended; track w.rank) {
                <div class="ut-maint-card">
                  <div class="ut-maint-top">
                    <span class="ut-maint-rank">WINDOW #{{ w.rank }}</span>
                    <span
                      class="ut-pill"
                      [class.ut-pill-ok]="riskTone(w.risk) === 'ok'"
                      [class.ut-pill-warn]="riskTone(w.risk) === 'warn'"
                      [class.ut-pill-err]="riskTone(w.risk) === 'err'"
                    >
                      {{ w.risk === 'safe' ? 'Quietest' : w.risk === 'low' ? 'Lower traffic' : 'More traffic' }}
                    </span>
                  </div>
                  <div class="ut-maint-time tabular-nums">{{ w.localLabel }}</div>
                  <div class="ut-maint-utc tabular-nums">{{ w.utcLabel }}</div>
                  <div class="ut-maint-meta tabular-nums">
                    <span>~{{ formatStat(w.avgActiveActors) }} avg actors</span>
                    <strong>{{ w.pctOfDailyPeak }}% of peak</strong>
                  </div>
                </div>
              }
            </div>
          }

          @if (u.maintenanceWindows.avoidPeaks.length > 0) {
            <div class="ut-avoid-strip">
              <span class="ut-avoid-label">Peak Windows to Avoid:</span>
              @for (peak of u.maintenanceWindows.avoidPeaks; track peak.dow + '-' + peak.startHour) {
                <span class="ut-pill ut-pill-err tabular-nums">
                  {{ peak.localLabel }} ({{ formatStat(peak.avgActiveActors) }} ·
                  {{ peak.pctOfDailyPeak }}%)
                </span>
              }
            </div>
          }
        </article>

        <!-- (c) Daily Active Users & Growth Trend -->
        <article
          class="ut-panel ut-growth-panel"
          [class.is-updating]="updating()"
          [attr.aria-busy]="updating()"
          aria-label="Daily Active Users and Growth Trend"
        >
          <div class="ut-panel-head">
            <div>
              <h3 class="ut-panel-title">Daily Active Users &amp; Growth Trend</h3>
              <p class="ut-panel-sub">“New” means first seen in this report and not seen in the preceding 30 days.</p>
            </div>
            <span
              class="ut-pill tabular-nums"
              [class.ut-pill-ok]="u.summary.dauTrendDeltaPct > 0"
              [class.ut-pill-warn]="u.summary.dauTrendDeltaPct < 0"
              [class.ut-pill-accent]="u.summary.dauTrendDeltaPct === 0"
            >
              {{ formatSignedPct(u.summary.dauTrendDeltaPct) }} vs prior {{ u.days }}d
            </span>
          </div>

          <div class="ut-grid-4">
            <div class="ut-kpi-card">
              <span class="ut-kpi-label">Avg DAU</span>
              <div class="ut-kpi-val-row">
                <span class="ut-kpi-val tabular-nums">{{ formatStat(u.summary.avgDau) }}</span>
                <span
                  class="ut-pill tabular-nums"
                  [class.ut-pill-ok]="u.summary.dauTrendDeltaPct > 0"
                  [class.ut-pill-warn]="u.summary.dauTrendDeltaPct < 0"
                  [class.ut-pill-muted]="u.summary.dauTrendDeltaPct === 0"
                >
                  {{ formatSignedPct(u.summary.dauTrendDeltaPct) }}
                </span>
              </div>
              <span class="ut-kpi-sub">Daily active actors</span>
            </div>

            <div class="ut-kpi-card">
              <span class="ut-kpi-label">Active Users</span>
              <div class="ut-kpi-val-row">
                <span class="ut-kpi-val tabular-nums">{{ formatInt(u.summary.wau) }}</span>
              </div>
              <span class="ut-kpi-sub tabular-nums">7d · 30d: {{ formatInt(u.summary.mau) }}</span>
            </div>

            <div class="ut-kpi-card">
              <span class="ut-kpi-label">Stickiness</span>
              <div class="ut-kpi-val-row">
                <span class="ut-kpi-val tabular-nums">{{ u.summary.stickinessPct }}%</span>
                <span class="ut-pill ut-pill-accent">{{ stickinessLabel(u.summary.stickinessPct) }}</span>
              </div>
              <span class="ut-kpi-sub">DAU / MAU ratio</span>
            </div>

            <div class="ut-kpi-card">
              <span class="ut-kpi-label">Avg Session</span>
              <div class="ut-kpi-val-row">
                <span class="ut-kpi-val tabular-nums">{{
                  formatDurationSec(u.summary.avgSessionSec)
                }}</span>
              </div>
              <span class="ut-kpi-sub tabular-nums">
                {{ u.summary.sessionsPerUserPerDay }} sessions / user / day
              </span>
            </div>
          </div>

          @if (chartModel().bars.length === 0) {
            <p class="ut-muted-note">No daily series points recorded in this window.</p>
          } @else {
            <div class="ut-chart-wrap">
              <div class="ut-chart-scroll">
                <svg
                  class="ut-trend-svg"
                  #trendSvg
                  [attr.viewBox]="'0 0 ' + chartModel().width + ' ' + chartModel().height"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label="Daily active users stacked bar chart with 7-day moving average"
                >
                  <title>Daily active users stacked bar chart with 7-day moving average</title>
                  @for (line of chartModel().gridLines; track line.y) {
                    <line
                      [attr.x1]="chartModel().padL"
                      [attr.y1]="line.y"
                      [attr.x2]="chartModel().width - chartModel().padR"
                      [attr.y2]="line.y"
                      stroke="var(--surface-border)"
                      stroke-dasharray="3 3"
                    />
                    <text
                      [attr.x]="chartModel().padL - 6"
                      [attr.y]="line.y + 4"
                      text-anchor="end"
                      font-size="10"
                      fill="var(--on-surface-muted)"
                    >
                      {{ line.value }}
                    </text>
                  }

                  @for (bar of chartModel().bars; track bar.date) {
                    <g
                      class="ut-chart-col"
                      tabindex="0"
                      [attr.data-bar-idx]="bar.index"
                      [attr.aria-label]="
                        bar.date + ': ' + bar.dau + ' DAU (' + bar.newActors + ' new, ' + bar.returningActors + ' returning)'
                      "
                      (mouseenter)="hoveredBarIndex.set(bar.index)"
                      (focus)="hoveredBarIndex.set(bar.index)"
                      (click)="hoveredBarIndex.set(bar.index)"
                      (keydown)="navigateChartBar($event, trendSvg, bar.index)"
                      (mouseleave)="hoveredBarIndex.set(null)"
                      (blur)="hoveredBarIndex.set(null)"
                    >
                      <rect
                        class="ut-bar-hit"
                        [attr.x]="bar.x - 2"
                        [attr.y]="chartModel().padT"
                        [attr.width]="bar.width + 4"
                        [attr.height]="chartModel().height - chartModel().padT - chartModel().padB"
                        fill="transparent"
                      />
                      <rect
                        class="ut-bar-ret"
                        [attr.x]="bar.x"
                        [attr.y]="bar.retY"
                        [attr.width]="bar.width"
                        [attr.height]="bar.retHeight"
                        rx="2"
                        fill="var(--accent)"
                        [attr.opacity]="bar.isSunday ? 1 : 0.82"
                      />
                      <rect
                        class="ut-bar-new"
                        [attr.x]="bar.x"
                        [attr.y]="bar.newY"
                        [attr.width]="bar.width"
                        [attr.height]="bar.newHeight"
                        rx="2"
                        fill="var(--info)"
                        opacity="0.9"
                      />
                    </g>
                  }

                  @for (lbl of chartModel().xAxisLabels; track lbl.x) {
                    <text
                      [attr.x]="lbl.x"
                      [attr.y]="chartModel().height - 6"
                      text-anchor="middle"
                      font-size="10"
                      fill="var(--on-surface-muted)"
                    >
                      {{ lbl.label }}
                    </text>
                  }

                  @if (chartModel().maPolylinePoints) {
                    <polyline
                      class="ut-ma-line"
                      fill="none"
                      stroke="var(--warning)"
                      stroke-width="2.5"
                      stroke-linejoin="round"
                      [attr.points]="chartModel().maPolylinePoints"
                    />
                  }
                </svg>
              </div>

              @if (hoveredBar(); as tip) {
                <div class="ut-chart-tooltip" role="status" aria-live="polite" [style.left.%]="tooltipLeftPct(tip)">
                  <div class="ut-tip-title">
                    {{ tip.date }}{{ tip.isSunday ? ' (Sunday)' : '' }}
                  </div>
                  <div class="tabular-nums">Total DAU: <strong>{{ formatInt(tip.dau) }}</strong></div>
                  <div class="tabular-nums ut-tip-ret">Returning: {{ formatInt(tip.returningActors) }}</div>
                  <div class="tabular-nums ut-tip-new">New: {{ formatInt(tip.newActors) }}</div>
                  <div class="tabular-nums ut-tip-ma">7d Avg: {{ formatStat(tip.ma7Dau) }}</div>
                </div>
              }
            </div>

            <div class="ut-chart-legend">
              <span class="ut-legend-item">
                <span class="ut-legend-swatch ut-legend-ret" aria-hidden="true"></span>
                Returning Users
              </span>
              <span class="ut-legend-item">
                <span class="ut-legend-swatch ut-legend-new" aria-hidden="true"></span>
                Newly observed
              </span>
              <span class="ut-legend-item">
                <span class="ut-legend-line" aria-hidden="true"></span>
                7-Day Moving Avg (DAU)
              </span>
            </div>
          }
        </article>

        <!-- (d) Temporal Habits 2-col row -->
        <div class="ut-grid-2">
          <article class="ut-panel" [class.is-updating]="updating()" aria-label="Usage by Time of Day">
            <div class="ut-panel-head">
              <div>
                <h3 class="ut-panel-title">Usage by Time of Day</h3>
                <p class="ut-panel-sub">{{ daypartSubtitle() }}</p>
              </div>
            </div>

            @if (u.daypartBreakdown.length === 0) {
              <p class="ut-muted-note">No daypart activity recorded yet.</p>
            } @else {
              <div>
                @for (dp of u.daypartBreakdown; track dp.key) {
                  <div class="ut-bar-row ut-daypart-row">
                    <div class="ut-bar-head">
                      <span class="ut-bar-title">{{ dp.label }}</span>
                      <span class="ut-bar-stats tabular-nums">
                        <strong>{{ dp.sharePct }}%</strong> · {{ formatInt(dp.uniqueActors) }} actors
                      </span>
                    </div>
                    <div
                      class="ut-bar-track"
                      role="progressbar"
                      aria-valuemin="0"
                      aria-valuemax="100"
                      [attr.aria-valuenow]="clampPct(dp.sharePct)"
                      [attr.aria-label]="dp.label + ' share of activity'"
                    >
                      <div
                        class="ut-bar-fill"
                        [class.ok]="dp.key === 'early_morning'"
                        [class.info]="dp.key === 'morning'"
                        [class.warn]="dp.key === 'night'"
                        [style.width.%]="clampPct(dp.sharePct)"
                      ></div>
                    </div>
                    @if (dp.topFeatures.length > 0) {
                      <div class="ut-feat-tags">
                        @for (feat of dp.topFeatures; track feat.featureKey) {
                          <span class="ut-feat-tag tabular-nums">
                            {{ feat.label }} {{ feat.sharePct }}%
                          </span>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            }
          </article>

          <article class="ut-panel" [class.is-updating]="updating()" aria-label="Weekday vs Weekend Rhythm">
            <div class="ut-panel-head">
              <div>
                <h3 class="ut-panel-title">Weekday vs. Weekend Rhythm</h3>
                <p class="ut-panel-sub">Average daily active users by day type</p>
              </div>
              <span
                class="ut-pill tabular-nums"
                [class.ut-pill-ok]="u.weekdayVsWeekend.sundayLiftPct >= 0"
                [class.ut-pill-warn]="u.weekdayVsWeekend.sundayLiftPct < 0"
              >
                Sunday {{ formatSignedPct(u.weekdayVsWeekend.sundayLiftPct) }}
              </span>
            </div>

            <div class="ut-wvw-grid">
              <div class="ut-wvw-box">
                <div class="ut-wvw-day">Mon–Fri</div>
                <div class="ut-wvw-val tabular-nums">{{ formatStat(u.weekdayVsWeekend.weekdayAvgDau) }}</div>
                <div class="ut-wvw-sub">avg DAU</div>
              </div>
              <div class="ut-wvw-box">
                <div class="ut-wvw-day">Saturday</div>
                <div class="ut-wvw-val tabular-nums">{{ formatStat(u.weekdayVsWeekend.saturdayAvgDau) }}</div>
                <div class="ut-wvw-sub tabular-nums">{{ saturdayDeltaText(u) }}</div>
              </div>
              <div class="ut-wvw-box highlight">
                <div class="ut-wvw-day">Sunday</div>
                <div class="ut-wvw-val tabular-nums">{{ formatStat(u.weekdayVsWeekend.sundayAvgDau) }}</div>
                <div class="ut-wvw-sub">
                  {{ u.weekdayVsWeekend.sundayLiftPct >= 0 ? 'Peak church day' : 'Weekend DAU' }}
                </div>
              </div>
            </div>

            <div class="ut-sub-divider">
              <h4 class="ut-panel-title">Feature Momentum (WoW)</h4>
              @if (u.featureTrends.length === 0) {
                <p class="ut-muted-note">No feature momentum data yet.</p>
              } @else {
                @for (ft of u.featureTrends; track ft.featureKey) {
                  <div class="ut-bar-row compact ut-feature-trend-row">
                    <div class="ut-bar-head">
                      <span class="ut-bar-title">{{ ft.label }}</span>
                      <span
                        class="ut-pill tabular-nums"
                        [class.ut-pill-ok]="ft.trendDeltaPct > 0"
                        [class.ut-pill-warn]="ft.trendDeltaPct < 0"
                        [class.ut-pill-muted]="ft.trendDeltaPct === 0"
                      >
                        {{ formatSignedPct(ft.trendDeltaPct) }} · Peak: {{ daypartLabel(ft.peakDaypart) }}
                      </span>
                    </div>
                  </div>
                }
              }
            </div>
          </article>
        </div>

        <!-- (e) Release Rollout & Engagement 2-col row -->
        <div class="ut-grid-2">
          <article class="ut-panel" [class.is-updating]="updating()" aria-label="App Version Adoption">
            <div class="ut-panel-head">
              <div>
                <h3 class="ut-panel-title">App Version Adoption &amp; Rollout</h3>
                <p class="ut-panel-sub">Latest version observed per active Android installation in this period.</p>
              </div>
              <span class="ut-pill ut-pill-muted tabular-nums">
                {{ u.versionAdoption.length }}
                {{ u.versionAdoption.length === 1 ? 'version shown' : 'versions shown' }}
              </span>
            </div>

            @if (u.versionAdoption.length === 0) {
              <p class="ut-muted-note">No app version telemetry recorded in this window.</p>
            } @else {
              <div>
                @for (ver of u.versionAdoption; track ver.appVersion + '-' + ver.platform) {
                  <div class="ut-bar-row ut-version-row">
                    <div class="ut-bar-head">
                      <span class="ut-bar-title">
                        <span>{{ ver.appVersion }}</span>
                        <span class="ut-pill ut-pill-muted">{{ platformLabel(ver.platform) }}</span>
                      </span>
                      <span class="ut-bar-stats tabular-nums">
                        <strong>{{ ver.sharePct }}%</strong> ({{ formatInt(ver.activeActors) }} installs) ·
                        <span
                          [class.ut-trend-pos]="ver.trend7dPct > 0"
                          [class.ut-trend-neg]="ver.trend7dPct < 0"
                        >
                          {{ formatSignedPct(ver.trend7dPct) }} 7d
                        </span>
                      </span>
                    </div>
                    <div
                      class="ut-bar-track"
                      role="progressbar"
                      aria-valuemin="0"
                      aria-valuemax="100"
                      [attr.aria-valuenow]="clampPct(ver.sharePct)"
                      [attr.aria-label]="ver.appVersion + ' adoption share'"
                    >
                      <div
                        class="ut-bar-fill"
                        [class.ok]="ver.trend7dPct > 0"
                        [class.warn]="ver.trend7dPct <= -20"
                        [class.info]="ver.trend7dPct <= 0 && ver.trend7dPct > -20"
                        [style.width.%]="clampPct(ver.sharePct)"
                      ></div>
                    </div>
                  </div>
                }
              </div>
            }
          </article>

          <article class="ut-panel" [class.is-updating]="updating()" aria-label="Session Depth and Return Cadence">
            <div class="ut-panel-head">
              <div>
                <h3 class="ut-panel-title">Session Depth &amp; Return Cadence</h3>
                <p class="ut-panel-sub">How long sessions last &amp; days active per week</p>
              </div>
            </div>

            <div>
              <h4 class="ut-sub-heading">Session Length</h4>
              @if (u.sessionDepth.durationBuckets.length === 0) {
                <p class="ut-muted-note">No session duration data recorded.</p>
              } @else {
                @for (b of u.sessionDepth.durationBuckets; track b.key) {
                  <div class="ut-bar-row compact ut-duration-row">
                    <div class="ut-bar-head">
                      <span class="ut-bar-title">{{ b.label }}</span>
                      <span class="ut-bar-stats tabular-nums">
                        <strong>{{ b.sharePct }}%</strong> ({{ formatInt(b.sessions) }})
                      </span>
                    </div>
                    <div
                      class="ut-bar-track"
                      role="progressbar"
                      aria-valuemin="0"
                      aria-valuemax="100"
                      [attr.aria-valuenow]="clampPct(b.sharePct)"
                      [attr.aria-label]="b.label + ' session share'"
                    >
                      <div
                        class="ut-bar-fill"
                        [class.warn]="b.key === 'under_1m'"
                        [class.info]="b.key === '1_to_5m'"
                        [class.ok]="b.key === 'over_15m'"
                        [style.width.%]="clampPct(b.sharePct)"
                      ></div>
                    </div>
                  </div>
                }
              }
            </div>

            <div class="ut-sub-divider">
              <h4 class="ut-sub-heading">Weekly Return Frequency</h4>
              @if (u.sessionDepth.returnCadence.length === 0) {
                <p class="ut-muted-note">No weekly cadence data recorded.</p>
              } @else {
                @for (c of u.sessionDepth.returnCadence; track c.key) {
                  <div class="ut-bar-row compact ut-cadence-row">
                    <div class="ut-bar-head">
                      <span class="ut-bar-title">{{ c.label }}</span>
                      <span class="ut-bar-stats tabular-nums">
                        <strong>{{ c.sharePct }}%</strong> ({{ formatInt(c.actors) }} users)
                      </span>
                    </div>
                    <div
                      class="ut-bar-track"
                      role="progressbar"
                      aria-valuemin="0"
                      aria-valuemax="100"
                      [attr.aria-valuenow]="clampPct(c.sharePct)"
                      [attr.aria-label]="c.label + ' return frequency share'"
                    >
                      <div
                        class="ut-bar-fill"
                        [class.warn]="c.key === '1_day'"
                        [class.info]="c.key === '2_to_3_days'"
                        [class.ok]="c.key === 'daily'"
                        [style.width.%]="clampPct(c.sharePct)"
                      ></div>
                    </div>
                  </div>
                }
              }
            </div>
          </article>
        </div>
      }
    </section>
  `,
})
export class UsageTrendsPanelComponent {
  readonly data = input<UsageTrendsResponse | null>(null);
  readonly loading = input<boolean>(false);
  readonly updating = input<boolean>(false);
  readonly timeMode = input<AdminTimeMode>('ops');
  readonly localOffsetMinutes = input<number>(0);

  readonly timeModeChange = output<AdminTimeMode>();

  readonly timeModes = TIME_MODES;
  readonly skeletonKpis = [0, 1, 2, 3] as const;
  readonly hoveredBarIndex = signal<number | null>(null);

  readonly localTzLabel = computed(() => formatTzOffsetLabel(this.localOffsetMinutes()));

  readonly sectionSubtitle = computed(() => {
    const mode = this.timeMode();
    if (mode === 'user_local') {
      return 'Devotional & viewing habits in each user’s own local clock (from tzOffsetMinutes)';
    }
    if (mode === 'utc') {
      return 'Maintenance windows, peak rhythms, growth & app rollout · UTC (UTC+00:00)';
    }
    return `Maintenance windows, peak rhythms, growth & app rollout · Ops Time (${this.localTzLabel()})`;
  });

  readonly daypartSubtitle = computed(() => {
    const mode = this.timeMode();
    if (mode === 'user_local') return 'In each user’s local clock';
    if (mode === 'utc') return 'In UTC (UTC+00:00)';
    return `In Ops Time (${this.localTzLabel()})`;
  });

  readonly chartModel = computed(() =>
    buildTrendChartModel(this.data()?.dailySeries ?? []),
  );

  readonly isTrendsEmpty = computed(() => {
    const u = this.data();
    if (!u) return false;
    return (
      u.summary.avgDau === 0 &&
      u.summary.wau === 0 &&
      u.summary.mau === 0 &&
      u.summary.totalSessions === 0 &&
      u.summary.livePulse.activeActorsLast15m === 0 &&
      u.dailySeries.length === 0 &&
      u.maintenanceWindows.recommended.length === 0 &&
      u.maintenanceWindows.avoidPeaks.length === 0 &&
      u.daypartBreakdown.length === 0 &&
      u.featureTrends.length === 0 &&
      u.versionAdoption.length === 0 &&
      u.sessionDepth.durationBuckets.length === 0 &&
      u.sessionDepth.returnCadence.length === 0
    );
  });

  readonly hoveredBar = computed<TrendChartBar | null>(() => {
    const idx = this.hoveredBarIndex();
    if (idx === null) return null;
    return this.chartModel().bars[idx] ?? null;
  });

  readonly clampPct = clampPct;
  readonly formatInt = formatInt;
  readonly formatStat = formatStat;
  readonly formatDurationSec = formatDurationSec;
  readonly formatSignedPct = formatSignedPct;
  readonly pulseTone = pulseTone;
  readonly pulseBadgeText = pulseBadgeText;
  readonly hasObservedTraffic = hasObservedTraffic;
  readonly pulseComparisonText = pulseComparisonText;
  readonly riskTone = maintenanceRiskTone;
  readonly daypartLabel = (key: DaypartKey): string => daypartShortLabel(key);

  selectTimeMode(mode: AdminTimeMode): void {
    this.timeModeChange.emit(mode);
  }

  navigateChartBar(event: KeyboardEvent, svg: Element, index: number): void {
    const count = this.chartModel().bars.length;
    if (count === 0) return;
    let next = index;
    switch (event.key) {
      case 'ArrowLeft':
        next = Math.max(0, index - 1);
        break;
      case 'ArrowRight':
        next = Math.min(count - 1, index + 1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = count - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.hoveredBarIndex.set(next);
    svg.querySelectorAll<SVGGElement>('.ut-chart-col')[next]?.focus();
  }

  stickinessLabel(pct: number): string {
    if (pct >= 25) return 'Healthy';
    if (pct >= 10) return 'Growing';
    return 'Early';
  }

  saturdayDeltaText(u: UsageTrendsResponse): string {
    const wd = u.weekdayVsWeekend.weekdayAvgDau;
    const sat = u.weekdayVsWeekend.saturdayAvgDau;
    if (wd <= 0) return sat > 0 ? '+100% vs wkday' : 'avg DAU';
    const pct = Math.round(((sat - wd) / wd) * 1000) / 10;
    return `${formatSignedPct(pct)} vs wkday`;
  }

  platformLabel(platform: string): string {
    return PLATFORM_LABELS[platform.toLowerCase()] ?? platform;
  }

  tooltipLeftPct(bar: TrendChartBar): number {
    const model = this.chartModel();
    if (model.width <= 0) return 2;
    const rawPct = (bar.cx / model.width) * 100;
    return Math.min(68, Math.max(2, rawPct - 8));
  }
}
