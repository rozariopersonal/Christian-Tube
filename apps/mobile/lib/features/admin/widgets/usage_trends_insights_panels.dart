import 'dart:math' as math;

import 'package:flutter/material.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../models/usage_trends_models.dart';
import 'usage_trends_chart.dart';
import 'usage_trends_ops_panel.dart';

/// Growth KPI grid (DAU/WAU/MAU/Stickiness/Avg Session) + stacked daily trend chart.
class UsageTrendsGrowthPanel extends StatelessWidget {
  final UsageTrendsData data;

  const UsageTrendsGrowthPanel({super.key, required this.data});

  @override
  Widget build(BuildContext context) {
    final screenClass = ScreenClass.of(context);
    final summary = data.summary;
    final deltaTone = summary.dauTrendDeltaPct >= 0
        ? UsageTrendsTone.ok
        : UsageTrendsTone.error;

    return UsageTrendsPanelCard(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          UsageTrendsPanelHeader(
            title: 'Daily Active Users & Growth Trend',
            subtitle: '“New” means first seen in this report and not seen in the preceding 30 days.',
            trailing: UsageTrendsPillBadge(
              label: '${formatSignedPct(summary.dauTrendDeltaPct)} vs prior ${data.days}d',
              tone: deltaTone,
            ),
          ),
          const SizedBox(height: 12),
          _GrowthKpiGrid(
            summary: summary,
            columns: screenClass.isCompact ? 2 : 4,
          ),
          const SizedBox(height: 14),
          UsageTrendsChart(series: data.dailySeries, days: data.days),
        ],
      ),
    );
  }
}

class _GrowthKpiGrid extends StatelessWidget {
  final UsageTrendsSummary summary;
  final int columns;

  const _GrowthKpiGrid({required this.summary, required this.columns});

  @override
  Widget build(BuildContext context) {
    final stickinessTone = summary.stickinessPct >= 25
        ? UsageTrendsTone.ok
        : (summary.stickinessPct >= 15
            ? UsageTrendsTone.primary
            : UsageTrendsTone.warn);
    final stickinessLabel = summary.stickinessPct >= 25
        ? 'Healthy'
        : (summary.stickinessPct >= 15 ? 'Moderate' : 'Low');
    final dauTone = summary.dauTrendDeltaPct >= 0
        ? UsageTrendsTone.ok
        : UsageTrendsTone.error;

    final items = <_GrowthKpiItem>[
      _GrowthKpiItem(
        label: 'Avg DAU',
        value: formatTrendsCount(summary.avgDau),
        badgeLabel: formatSignedPct(summary.dauTrendDeltaPct),
        badgeTone: dauTone,
        subtext: 'Daily active actors',
      ),
      _GrowthKpiItem(
        label: 'Active Users',
        value: formatTrendsGroupedInt(summary.wau),
        subtext: '7d · 30d: ${formatTrendsGroupedInt(summary.mau)}',
      ),
      _GrowthKpiItem(
        label: 'Stickiness',
        value: '${summary.stickinessPct.toStringAsFixed(1)}%',
        badgeLabel: stickinessLabel,
        badgeTone: stickinessTone,
        subtext: 'DAU / MAU ratio',
      ),
      _GrowthKpiItem(
        label: 'Avg Session',
        value: formatSessionDuration(summary.avgSessionSec),
        subtext:
            '${summary.sessionsPerUserPerDay.toStringAsFixed(1)} sessions / user / day',
      ),
    ];

    const spacing = 8.0;
    return LayoutBuilder(
      builder: (context, constraints) {
        final totalSpacing = spacing * (columns - 1);
        final itemWidth = math.max(
          0.0,
          (constraints.maxWidth - totalSpacing - 0.5) / columns,
        );
        return Wrap(
          spacing: spacing,
          runSpacing: spacing,
          children: [
            for (final item in items)
              SizedBox(width: itemWidth, child: _GrowthKpiTile(item: item)),
          ],
        );
      },
    );
  }
}

class _GrowthKpiItem {
  final String label;
  final String value;
  final String? badgeLabel;
  final UsageTrendsTone badgeTone;
  final String subtext;

  const _GrowthKpiItem({
    required this.label,
    required this.value,
    this.badgeLabel,
    this.badgeTone = UsageTrendsTone.neutral,
    required this.subtext,
  });
}

class _GrowthKpiTile extends StatelessWidget {
  final _GrowthKpiItem item;

  const _GrowthKpiTile({required this.item});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            item.label,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: tokens.onSurfaceMuted,
            ),
          ),
          const SizedBox(height: 6),
          SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 6,
              runSpacing: 4,
              children: [
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    item.value,
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w800,
                      color: tokens.onSurface,
                    ),
                  ),
                ),
                if (item.badgeLabel != null)
                  UsageTrendsPillBadge(
                    label: item.badgeLabel!,
                    tone: item.badgeTone,
                  ),
              ],
            ),
          ),
          const SizedBox(height: 4),
          Text(
            item.subtext,
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          ),
        ],
      ),
    );
  }
}

/// Daypart engagement breakdown with top 2 feature tags per slot.
class DaypartBreakdownPanel extends StatelessWidget {
  final List<DaypartBreakdownItem> dayparts;
  final AdminTimeMode timeMode;
  final int localTzOffsetMinutes;

  const DaypartBreakdownPanel({
    super.key,
    required this.dayparts,
    required this.timeMode,
    required this.localTzOffsetMinutes,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final subtitle = switch (timeMode) {
      AdminTimeMode.userLocal => 'In each user\'s local clock',
      AdminTimeMode.utc => 'In UTC (UTC+00:00)',
      AdminTimeMode.ops =>
        'In Ops Time (${formatUtcOffset(localTzOffsetMinutes)})',
    };

    double maxShare = 0;
    for (final d in dayparts) {
      if (d.sharePct > maxShare) maxShare = d.sharePct;
    }

    return UsageTrendsPanelCard(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          UsageTrendsPanelHeader(
            title: 'Usage by Time of Day',
            subtitle: subtitle,
          ),
          const SizedBox(height: 8),
          if (dayparts.isEmpty)
            Text(
              'No daypart activity recorded.',
              style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
            )
          else
            Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (int i = 0; i < dayparts.length; i++)
                  UsageTrendsProgressRow(
                    title: dayparts[i].label,
                    statsText:
                        '${dayparts[i].sharePct.toStringAsFixed(1)}% · ${formatTrendsGroupedInt(dayparts[i].uniqueActors)} users',
                    progress: maxShare > 0
                        ? (dayparts[i].sharePct / math.max(maxShare, 35.0))
                        : 0,
                    tone: _daypartTone(dayparts[i].key),
                    tags: [
                      for (final feat in dayparts[i].topFeatures)
                        '${feat.label.isNotEmpty ? feat.label : feat.featureKey} ${feat.sharePct.toStringAsFixed(0)}%',
                    ],
                    showDivider: i < dayparts.length - 1,
                  ),
              ],
            ),
        ],
      ),
    );
  }

  UsageTrendsTone _daypartTone(String key) {
    switch (key) {
      case 'early_morning':
        return UsageTrendsTone.ok;
      case 'morning':
        return UsageTrendsTone.secondary;
      case 'night':
        return UsageTrendsTone.warn;
      default:
        return UsageTrendsTone.primary;
    }
  }
}

/// Weekday vs. Saturday vs. Sunday comparison card + Feature Momentum WoW list.
class WeekdayAndMomentumPanel extends StatelessWidget {
  final WeekdayVsWeekendData weekdayVsWeekend;
  final List<FeatureTrendItem> featureTrends;

  const WeekdayAndMomentumPanel({
    super.key,
    required this.weekdayVsWeekend,
    required this.featureTrends,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final screenClass = ScreenClass.of(context);
    final lift = weekdayVsWeekend.sundayLiftPct;
    final liftTone =
        lift >= 0 ? UsageTrendsTone.ok : UsageTrendsTone.warn;

    return UsageTrendsPanelCard(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          UsageTrendsPanelHeader(
            title: 'Weekday vs. Weekend Rhythm',
            subtitle: 'Average daily active users by day type',
            trailing: UsageTrendsPillBadge(
              label: 'Sunday ${formatSignedPct(lift)}',
              tone: liftTone,
            ),
          ),
          const SizedBox(height: 10),
          _WeekdayComparisonGrid(
            data: weekdayVsWeekend,
            columns: screenClass.isCompact ? 1 : 3,
          ),
          const SizedBox(height: 14),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.only(top: 12),
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: tokens.surfaceBorder)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Feature Momentum',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: tokens.onSurface,
                  ),
                ),
                const SizedBox(height: 6),
                if (featureTrends.isEmpty)
                  Text(
                    'No feature momentum data recorded.',
                    style:
                        TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
                  )
                else
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (int i = 0; i < featureTrends.length; i++)
                        _FeatureMomentumRow(
                          item: featureTrends[i],
                          showDivider: i < featureTrends.length - 1,
                        ),
                    ],
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _WeekdayComparisonGrid extends StatelessWidget {
  final WeekdayVsWeekendData data;
  final int columns;

  const _WeekdayComparisonGrid({required this.data, required this.columns});

  @override
  Widget build(BuildContext context) {
    final satDelta = data.weekdayAvgDau > 0
        ? ((data.saturdayAvgDau - data.weekdayAvgDau) / data.weekdayAvgDau) *
            100
        : 0.0;
    final boxes = [
      (
        day: 'Mon–Fri',
        value: formatTrendsCount(data.weekdayAvgDau),
        sub: 'avg DAU',
        highlight: false,
      ),
      (
        day: 'Saturday',
        value: formatTrendsCount(data.saturdayAvgDau),
        sub: '${formatSignedPct(satDelta)} vs wkday',
        highlight: false,
      ),
      (
        day: 'Sunday',
        value: formatTrendsCount(data.sundayAvgDau),
        sub: 'Sunday rhythm',
        highlight: true,
      ),
    ];

    const spacing = 8.0;
    return LayoutBuilder(
      builder: (context, constraints) {
        final totalSpacing = spacing * (columns - 1);
        final itemWidth = math.max(
          0.0,
          (constraints.maxWidth - totalSpacing - 0.5) / columns,
        );
        return Wrap(
          spacing: spacing,
          runSpacing: spacing,
          children: [
            for (final b in boxes)
              SizedBox(
                width: itemWidth,
                child: _WeekdayBox(
                  dayLabel: b.day,
                  value: b.value,
                  subtext: b.sub,
                  highlight: b.highlight,
                ),
              ),
          ],
        );
      },
    );
  }
}

class _WeekdayBox extends StatelessWidget {
  final String dayLabel;
  final String value;
  final String subtext;
  final bool highlight;

  const _WeekdayBox({
    required this.dayLabel,
    required this.value,
    required this.subtext,
    required this.highlight,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final bg = highlight
        ? colorScheme.primary.withValues(alpha: 0.14)
        : tokens.surfaceVariant;
    final border = highlight ? colorScheme.primary : tokens.surfaceBorder;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: border),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            dayLabel.toUpperCase(),
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: highlight ? colorScheme.primary : tokens.onSurfaceMuted,
            ),
          ),
          const SizedBox(height: 2),
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              value,
              style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w800,
                    color: tokens.onSurface,
                  ),
            ),
          ),
          const SizedBox(height: 2),
          Text(
            subtext,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          ),
        ],
      ),
    );
  }
}

class _FeatureMomentumRow extends StatelessWidget {
  final FeatureTrendItem item;
  final bool showDivider;

  const _FeatureMomentumRow({
    required this.item,
    required this.showDivider,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final tone = item.trendDeltaPct >= 10
        ? UsageTrendsTone.ok
        : (item.trendDeltaPct >= 0
            ? UsageTrendsTone.primary
            : UsageTrendsTone.warn);
    final peakName = _humanDaypart(item.peakDaypart);

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: showDivider
          ? BoxDecoration(
              border: Border(bottom: BorderSide(color: tokens.surfaceBorder)),
            )
          : null,
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 8,
        runSpacing: 6,
        children: [
          Text(
            item.label.isNotEmpty ? item.label : item.featureKey,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: tokens.onSurface,
            ),
          ),
          UsageTrendsPillBadge(
            label: '${formatSignedPct(item.trendDeltaPct)} · Peak: $peakName',
            tone: tone,
          ),
        ],
      ),
    );
  }

  String _humanDaypart(String key) {
    switch (key) {
      case 'early_morning':
        return 'Early Morning';
      case 'morning':
        return 'Morning';
      case 'afternoon':
        return 'Afternoon';
      case 'evening':
        return 'Evening';
      case 'night':
        return 'Night';
      default:
        return key;
    }
  }
}

/// Latest observed app version per active Android installation.
class VersionAdoptionPanel extends StatelessWidget {
  final List<VersionAdoptionItem> versions;

  const VersionAdoptionPanel({super.key, required this.versions});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return UsageTrendsPanelCard(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          UsageTrendsPanelHeader(
            title: 'App Version Adoption & Rollout',
            subtitle: 'Latest version observed per active Android installation in this period.',
            trailing: UsageTrendsPillBadge(
              label: '${versions.length} versions shown',
              tone: UsageTrendsTone.neutral,
            ),
          ),
          const SizedBox(height: 8),
          if (versions.isEmpty)
            Text(
              'No app version telemetry recorded in this window.',
              style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
            )
          else
            Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (int i = 0; i < versions.length; i++)
                  _VersionRow(
                    item: versions[i],
                    showDivider: i < versions.length - 1,
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

class _VersionRow extends StatelessWidget {
  final VersionAdoptionItem item;
  final bool showDivider;

  const _VersionRow({required this.item, required this.showDivider});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final tone = item.trend7dPct >= 10
        ? UsageTrendsTone.ok
        : (item.trend7dPct < -15
            ? UsageTrendsTone.warn
            : UsageTrendsTone.secondary);
    final fillColor = resolveTrendsToneColor(tone, tokens, colorScheme);
    final trendColor = item.trend7dPct >= 0
        ? colorScheme.tertiary
        : tokens.onSurfaceMuted;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: showDivider
          ? BoxDecoration(
              border: Border(bottom: BorderSide(color: tokens.surfaceBorder)),
            )
          : null,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 6,
              children: [
                Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 6,
                  runSpacing: 4,
                  children: [
                    Text(
                      item.appVersion,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: tokens.onSurface,
                      ),
                    ),
                    UsageTrendsPillBadge(
                      label: item.platform,
                      tone: UsageTrendsTone.neutral,
                    ),
                  ],
                ),
                Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 6,
                  runSpacing: 4,
                  children: [
                    Text(
                      '${item.sharePct.toStringAsFixed(1)}% (${formatTrendsGroupedInt(item.activeActors)} installs)',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: tokens.onSurface,
                      ),
                    ),
                    Text(
                      '${formatSignedPct(item.trend7dPct, decimals: 0)} 7d',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: trendColor,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: (item.sharePct / 100).clamp(0.0, 1.0),
              minHeight: 7,
              backgroundColor: tokens.surfaceVariant,
              valueColor: AlwaysStoppedAnimation<Color>(fillColor),
            ),
          ),
        ],
      ),
    );
  }
}

/// Session length buckets + weekly return cadence bars.
class SessionDepthPanel extends StatelessWidget {
  final List<BucketShareItem> durationBuckets;
  final List<BucketShareItem> returnCadence;

  const SessionDepthPanel({
    super.key,
    required this.durationBuckets,
    required this.returnCadence,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return UsageTrendsPanelCard(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const UsageTrendsPanelHeader(
            title: 'Session Depth & Return Cadence',
            subtitle: 'How long sessions last & days active per week',
          ),
          const SizedBox(height: 12),
          Text(
            'SESSION LENGTH',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: tokens.onSurfaceMuted,
            ),
          ),
          const SizedBox(height: 4),
          if (durationBuckets.isEmpty)
            Text(
              'No session duration data recorded.',
              style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
            )
          else
            Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (int i = 0; i < durationBuckets.length; i++)
                  UsageTrendsProgressRow(
                    title: durationBuckets[i].label,
                    statsText:
                        '${durationBuckets[i].sharePct.toStringAsFixed(1)}% (${formatTrendsGroupedInt(durationBuckets[i].count)})',
                    progress: durationBuckets[i].sharePct / 100.0,
                    tone: _bucketTone(durationBuckets[i].key),
                    showDivider: i < durationBuckets.length - 1,
                  ),
              ],
            ),
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.only(top: 10),
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: tokens.surfaceBorder)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'WEEKLY RETURN FREQUENCY',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: tokens.onSurfaceMuted,
                  ),
                ),
                const SizedBox(height: 4),
                if (returnCadence.isEmpty)
                  Text(
                    'No weekly cadence data recorded.',
                    style:
                        TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
                  )
                else
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (int i = 0; i < returnCadence.length; i++)
                        UsageTrendsProgressRow(
                          title: returnCadence[i].label,
                          statsText:
                              '${returnCadence[i].sharePct.toStringAsFixed(1)}% (${formatTrendsGroupedInt(returnCadence[i].count)} users)',
                          progress: returnCadence[i].sharePct / 100.0,
                          tone: _bucketTone(returnCadence[i].key),
                          showDivider: i < returnCadence.length - 1,
                        ),
                    ],
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  UsageTrendsTone _bucketTone(String key) {
    switch (key) {
      case 'under_1m':
      case '1_day':
        return UsageTrendsTone.warn;
      case '1_to_5m':
      case '2_to_3_days':
        return UsageTrendsTone.secondary;
      case 'over_15m':
      case 'daily':
        return UsageTrendsTone.ok;
      default:
        return UsageTrendsTone.primary;
    }
  }
}
