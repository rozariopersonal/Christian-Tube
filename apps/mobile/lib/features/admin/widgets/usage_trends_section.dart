import 'package:flutter/material.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../models/usage_trends_models.dart';
import 'usage_trends_insights_panels.dart';
import 'usage_trends_ops_panel.dart';

/// Admin analytics section for release readiness, growth trends, dayparts, and version rollout.
class UsageTrendsSection extends StatelessWidget {
  final UsageTrendsData? data;
  final AdminTimeMode timeMode;
  final int localTzOffsetMinutes;
  final ValueChanged<AdminTimeMode> onTimeModeChanged;
  final bool enabled;

  const UsageTrendsSection({
    super.key,
    required this.data,
    required this.timeMode,
    required this.localTzOffsetMinutes,
    required this.onTimeModeChanged,
    this.enabled = true,
  });

  @override
  Widget build(BuildContext context) {
    final screenClass = ScreenClass.of(context);
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    final subtitle = switch (timeMode) {
      AdminTimeMode.ops =>
        'Maintenance windows, peak rhythms & rollout · Ops Time (${formatUtcOffset(localTzOffsetMinutes)})',
      AdminTimeMode.utc =>
        'Maintenance windows, peak rhythms & rollout · UTC (UTC+00:00)',
      AdminTimeMode.userLocal =>
        'Devotional & viewing habits in each user\'s own local clock',
    };

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        UsageTrendsPanelCard(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.insights_rounded, size: 20, color: tokens.accent),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Usage Trends & Release Operations',
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: tokens.onSurface,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                subtitle,
                style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  for (final mode in AdminTimeMode.values)
                    ChoiceChip(
                      label: Text(
                        mode.shortLabel,
                        style: const TextStyle(fontSize: 13),
                      ),
                      selected: timeMode == mode,
                      onSelected:
                          enabled ? (_) => onTimeModeChanged(mode) : null,
                      selectedColor: colorScheme.primaryContainer,
                      backgroundColor: tokens.surfaceVariant,
                      side: BorderSide(
                        color: timeMode == mode
                            ? colorScheme.primary
                            : tokens.surfaceBorder,
                      ),
                      labelStyle: TextStyle(
                        fontSize: 13,
                        fontWeight: timeMode == mode
                            ? FontWeight.w600
                            : FontWeight.normal,
                        color: timeMode == mode
                            ? colorScheme.onPrimaryContainer
                            : tokens.onSurface,
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        if (data == null)
          const _EmptyTrendsCard(
            title: 'Usage trends are unavailable right now',
            subtitle:
                'Other analytics remain accessible. Pull down or tap Refresh to retry.',
          )
        else if (data!.isEmpty)
          const _EmptyTrendsCard(
            title: 'No usage trend events recorded in this window',
            subtitle:
                'Maintenance windows, DAU/WAU/MAU trends, daypart habits, and app version rollout will appear here once traffic is recorded.',
          )
        else ...[
          MaintenanceReadinessPanel(
            days: data!.days,
            livePulse: data!.summary.livePulse,
            recommendedWindows: data!.recommendedWindows,
            avoidPeaks: data!.avoidPeaks,
          ),
          const SizedBox(height: 14),
          UsageTrendsGrowthPanel(data: data!),
          const SizedBox(height: 14),
          if (screenClass == ScreenClass.expanded)
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: DaypartBreakdownPanel(
                    dayparts: data!.daypartBreakdown,
                    timeMode: timeMode,
                    localTzOffsetMinutes: localTzOffsetMinutes,
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: WeekdayAndMomentumPanel(
                    weekdayVsWeekend: data!.weekdayVsWeekend,
                    featureTrends: data!.featureTrends,
                  ),
                ),
              ],
            )
          else ...[
            DaypartBreakdownPanel(
              dayparts: data!.daypartBreakdown,
              timeMode: timeMode,
              localTzOffsetMinutes: localTzOffsetMinutes,
            ),
            const SizedBox(height: 14),
            WeekdayAndMomentumPanel(
              weekdayVsWeekend: data!.weekdayVsWeekend,
              featureTrends: data!.featureTrends,
            ),
          ],
          const SizedBox(height: 14),
          if (screenClass == ScreenClass.expanded)
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: VersionAdoptionPanel(versions: data!.versionAdoption),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: SessionDepthPanel(
                    durationBuckets: data!.durationBuckets,
                    returnCadence: data!.returnCadence,
                  ),
                ),
              ],
            )
          else ...[
            VersionAdoptionPanel(versions: data!.versionAdoption),
            const SizedBox(height: 14),
            SessionDepthPanel(
              durationBuckets: data!.durationBuckets,
              returnCadence: data!.returnCadence,
            ),
          ],
        ],
      ],
    );
  }
}

class _EmptyTrendsCard extends StatelessWidget {
  final String title;
  final String subtitle;

  const _EmptyTrendsCard({
    required this.title,
    required this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return UsageTrendsPanelCard(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: tokens.accent.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(Icons.schedule_outlined, size: 20, color: tokens.accent),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: tokens.onSurface,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  subtitle,
                  style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
