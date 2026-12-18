import 'package:flutter/material.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../models/admin_analytics_models.dart';

/// Shared card container styled strictly with [AppTokens].
class _SectionCard extends StatelessWidget {
  final Widget child;

  const _SectionCard({required this.child});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: child,
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? subtitle;

  const _SectionHeader({
    required this.icon,
    required this.title,
    this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(icon, size: 20, color: tokens.accent),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                title,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                  color: tokens.onSurface,
                ),
              ),
            ),
          ],
        ),
        if (subtitle != null) ...[
          const SizedBox(height: 4),
          Text(
            subtitle!,
            style: theme.textTheme.bodyMedium?.copyWith(
              fontSize: 13,
              color: tokens.onSurfaceMuted,
            ),
          ),
        ],
      ],
    );
  }
}

class _MetricPill extends StatelessWidget {
  final String label;
  final Color? textColor;
  final Color? backgroundColor;

  const _MetricPill({
    required this.label,
    this.textColor,
    this.backgroundColor,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: backgroundColor ?? tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 13,
          fontWeight: FontWeight.w500,
          color: textColor ?? tokens.onSurface,
        ),
      ),
    );
  }
}

/// Horizontally scrollable period (`7d`, `30d`, `90d`) and platform chips.
class AnalyticsFilterBar extends StatelessWidget {
  final int selectedDays;
  final String selectedPlatform;
  final bool enabled;
  final ValueChanged<int> onDaysChanged;
  final ValueChanged<String> onPlatformChanged;

  const AnalyticsFilterBar({
    super.key,
    required this.selectedDays,
    required this.selectedPlatform,
    required this.enabled,
    required this.onDaysChanged,
    required this.onPlatformChanged,
  });

  static const List<int> _dayOptions = [7, 30, 90];
  static const List<(String, String)> _platformOptions = [
    ('all', 'All'),
    ('android', 'Android'),
    ('ios', 'iOS'),
    ('web', 'Web'),
  ];

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          for (final days in _dayOptions) ...[
            ChoiceChip(
              label: Text('${days}d', style: const TextStyle(fontSize: 13)),
              selected: selectedDays == days,
              onSelected: enabled ? (_) => onDaysChanged(days) : null,
              selectedColor: colorScheme.primaryContainer,
              backgroundColor: tokens.surface,
              side: BorderSide(color: tokens.surfaceBorder),
              labelStyle: TextStyle(
                fontSize: 13,
                fontWeight: selectedDays == days
                    ? FontWeight.w600
                    : FontWeight.normal,
                color: selectedDays == days
                    ? colorScheme.onPrimaryContainer
                    : tokens.onSurface,
              ),
            ),
            const SizedBox(width: 8),
          ],
          Container(
            width: 1,
            height: 24,
            margin: const EdgeInsets.symmetric(horizontal: 4),
            color: tokens.surfaceBorder,
          ),
          const SizedBox(width: 8),
          for (final option in _platformOptions) ...[
            ChoiceChip(
              label: Text(option.$2, style: const TextStyle(fontSize: 13)),
              selected: selectedPlatform == option.$1,
              onSelected: enabled ? (_) => onPlatformChanged(option.$1) : null,
              selectedColor: colorScheme.primaryContainer,
              backgroundColor: tokens.surface,
              side: BorderSide(color: tokens.surfaceBorder),
              labelStyle: TextStyle(
                fontSize: 13,
                fontWeight: selectedPlatform == option.$1
                    ? FontWeight.w600
                    : FontWeight.normal,
                color: selectedPlatform == option.$1
                    ? colorScheme.onPrimaryContainer
                    : tokens.onSurface,
              ),
            ),
            const SizedBox(width: 8),
          ],
        ],
      ),
    );
  }
}

/// Adaptive KPI summary grid (2 columns on `compact`, 4 on `medium`/`expanded`).
class AnalyticsKpiGrid extends StatelessWidget {
  final HeatmapReport heatmap;

  const AnalyticsKpiGrid({super.key, required this.heatmap});

  @override
  Widget build(BuildContext context) {
    final screenClass = ScreenClass.of(context);
    final columns = screenClass.isCompact ? 2 : 4;
    final colorScheme = Theme.of(context).colorScheme;
    final tokens = context.tokens;

    final lift = heatmap.nudgeSummary.liftPct;
    final liftPrefix = lift >= 0 ? '+' : '';
    final items = [
      (
        label: 'Active Actors',
        value: '${heatmap.totalActiveActors}',
        icon: Icons.people_outline,
        accent: colorScheme.primary,
      ),
      (
        label: 'Total Events',
        value: '${heatmap.totalEvents}',
        icon: Icons.bolt_outlined,
        accent: tokens.accent,
      ),
      (
        label: 'Avg Dwell',
        value: '${heatmap.avgSessionDwellSec.toStringAsFixed(1)}s',
        icon: Icons.timer_outlined,
        accent: colorScheme.tertiary,
      ),
      (
        label: 'Nudge Lift',
        value: '$liftPrefix${lift.toStringAsFixed(1)}%',
        icon: Icons.trending_up,
        accent: lift >= 0 ? colorScheme.tertiary : colorScheme.error,
      ),
    ];

    final rows = <Widget>[];
    for (int i = 0; i < items.length; i += columns) {
      final slice = items.skip(i).take(columns).toList(growable: false);
      if (rows.isNotEmpty) {
        rows.add(const SizedBox(height: 10));
      }
      rows.add(
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (int j = 0; j < slice.length; j++) ...[
                if (j > 0) const SizedBox(width: 10),
                Expanded(
                  child: _KpiTile(
                    label: slice[j].label,
                    value: slice[j].value,
                    icon: slice[j].icon,
                    accentColor: slice[j].accent,
                  ),
                ),
              ],
            ],
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: rows,
    );
  }
}

class _KpiTile extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;
  final Color accentColor;

  const _KpiTile({
    required this.label,
    required this.value,
    required this.icon,
    required this.accentColor,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: accentColor),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  label,
                  style: TextStyle(
                    fontSize: 13,
                    color: tokens.onSurfaceMuted,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            value,
            style: theme.textTheme.headlineSmall?.copyWith(
              fontWeight: FontWeight.bold,
              color: tokens.onSurface,
            ),
          ),
        ],
      ),
    );
  }
}

/// Top under-adopted features with strong repeat usage or dwell.
class HiddenGemsSection extends StatelessWidget {
  final HiddenGemsReport report;

  const HiddenGemsSection({super.key, required this.report});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;

    return _SectionCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _SectionHeader(
            icon: Icons.auto_awesome_outlined,
            title: 'Hidden Gems',
            subtitle: 'Under-adopted features (<30% reach) with high retention',
          ),
          const SizedBox(height: 12),
          if (report.gems.isEmpty)
            Text(
              'No hidden gems detected for this window.',
              style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
            )
          else
            Column(
              children: [
                for (int i = 0; i < report.gems.length; i++) ...[
                  if (i > 0) const SizedBox(height: 10),
                  _HiddenGemTile(
                    gem: report.gems[i],
                    badgeColor: colorScheme.primaryContainer,
                    badgeTextColor: colorScheme.onPrimaryContainer,
                  ),
                ],
              ],
            ),
        ],
      ),
    );
  }
}

class _HiddenGemTile extends StatelessWidget {
  final FeatureHeatmapRow gem;
  final Color badgeColor;
  final Color badgeTextColor;

  const _HiddenGemTile({
    required this.gem,
    required this.badgeColor,
    required this.badgeTextColor,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  gem.label,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: tokens.onSurface,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              _MetricPill(
                label: 'Score ${gem.hiddenGemScore.toStringAsFixed(1)}',
                backgroundColor: badgeColor,
                textColor: badgeTextColor,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _MetricPill(
                  label: 'Adoption ${gem.adoptionPct.toStringAsFixed(1)}%'),
              _MetricPill(
                  label: '7d Repeat ${gem.repeat7dPct.toStringAsFixed(1)}%'),
              _MetricPill(
                  label: 'Dwell ${gem.avgDwellSec.toStringAsFixed(1)}s'),
            ],
          ),
        ],
      ),
    );
  }
}

/// Feature adoption heatmap list with progress bars, repeat rate, dwell, and trend.
class FeatureHeatmapSection extends StatelessWidget {
  final HeatmapReport report;

  const FeatureHeatmapSection({super.key, required this.report});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return _SectionCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _SectionHeader(
            icon: Icons.bar_chart_rounded,
            title: 'Feature Usage Heatmap',
            subtitle: 'Adoption %, 7-day repeat %, average dwell, and trend delta',
          ),
          const SizedBox(height: 12),
          if (report.features.isEmpty)
            Text(
              'No feature events recorded in this period.',
              style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
            )
          else
            Column(
              children: [
                for (int i = 0; i < report.features.length; i++) ...[
                  if (i > 0) const SizedBox(height: 10),
                  _FeatureHeatmapTile(row: report.features[i]),
                ],
              ],
            ),
        ],
      ),
    );
  }
}

class _FeatureHeatmapTile extends StatelessWidget {
  final FeatureHeatmapRow row;

  const _FeatureHeatmapTile({required this.row});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final positive = row.trendDeltaPct >= 0;
    final trendPrefix = positive ? '+' : '';
    final trendColor = positive ? colorScheme.tertiary : colorScheme.error;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  row.label,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: tokens.onSurface,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Text(
                '$trendPrefix${row.trendDeltaPct.toStringAsFixed(1)}%',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.bold,
                  color: trendColor,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: (row.adoptionPct / 100).clamp(0.0, 1.0),
              minHeight: 7,
              backgroundColor: tokens.surface,
              valueColor: AlwaysStoppedAnimation<Color>(colorScheme.primary),
            ),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _MetricPill(
                  label: 'Adoption ${row.adoptionPct.toStringAsFixed(1)}%'),
              _MetricPill(
                  label: '7d Repeat ${row.repeat7dPct.toStringAsFixed(1)}%'),
              _MetricPill(
                  label: 'Dwell ${row.avgDwellSec.toStringAsFixed(1)}s'),
              _MetricPill(
                label:
                    '${row.totalEvents} events (${row.eventsPerUser.toStringAsFixed(1)}/u)',
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Settings adoption, non-default rates, and toggle-churn distributions.
class SettingsHeatmapSection extends StatelessWidget {
  final SettingsHeatmapReport report;

  const SettingsHeatmapSection({super.key, required this.report});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return _SectionCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _SectionHeader(
            icon: Icons.tune_outlined,
            title: 'Settings Usage & Toggle Churn',
            subtitle: 'Non-default adoption and multi-toggle churn per setting',
          ),
          const SizedBox(height: 12),
          if (report.settings.isEmpty)
            Text(
              'No setting changes recorded in this period.',
              style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
            )
          else
            Column(
              children: [
                for (int i = 0; i < report.settings.length; i++) ...[
                  if (i > 0) const SizedBox(height: 10),
                  _SettingHeatmapTile(row: report.settings[i]),
                ],
              ],
            ),
        ],
      ),
    );
  }
}

class _SettingHeatmapTile extends StatelessWidget {
  final SettingHeatmapRow row;

  const _SettingHeatmapTile({required this.row});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final highChurn = row.toggleChurnPct >= 20.0;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  row.settingKey,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: tokens.onSurface,
                  ),
                ),
              ),
              if (row.defaultValue != null) ...[
                const SizedBox(width: 8),
                _MetricPill(label: 'Default: ${row.defaultValue}'),
              ],
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _MetricPill(label: '${row.uniqueChangers} changers'),
              _MetricPill(label: '${row.totalChanges} changes'),
              _MetricPill(
                  label: 'Non-default ${row.nonDefaultPct.toStringAsFixed(1)}%'),
              _MetricPill(
                label: 'Churn ${row.toggleChurnPct.toStringAsFixed(1)}%',
                textColor: highChurn ? tokens.watchLater : tokens.onSurface,
              ),
            ],
          ),
          if (row.distribution.isNotEmpty) ...[
            const SizedBox(height: 10),
            for (int i = 0; i < row.distribution.length; i++) ...[
              if (i > 0) const SizedBox(height: 6),
              _DistributionRow(
                item: row.distribution[i],
                barColor: row.distribution[i].isDefault
                    ? tokens.onSurfaceMuted
                    : colorScheme.primary,
              ),
            ],
          ],
        ],
      ),
    );
  }
}

class _DistributionRow extends StatelessWidget {
  final SettingDistributionItem item;
  final Color barColor;

  const _DistributionRow({required this.item, required this.barColor});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final defaultSuffix = item.isDefault ? ' (default)' : '';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                '${item.value}$defaultSuffix',
                style: TextStyle(fontSize: 13, color: tokens.onSurface),
              ),
            ),
            const SizedBox(width: 8),
            Text(
              '${item.pct.toStringAsFixed(1)}% (${item.count})',
              style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
            ),
          ],
        ),
        const SizedBox(height: 4),
        ClipRRect(
          borderRadius: BorderRadius.circular(3),
          child: LinearProgressIndicator(
            value: (item.pct / 100).clamp(0.0, 1.0),
            minHeight: 5,
            backgroundColor: tokens.surface,
            valueColor: AlwaysStoppedAnimation<Color>(barColor),
          ),
        ),
      ],
    );
  }
}

/// Discovery nudge treatment vs. holdout conversion funnel summary card.
class NudgeFunnelSection extends StatelessWidget {
  final NudgeFunnelSummary summary;

  const NudgeFunnelSection({super.key, required this.summary});

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final liftPositive = summary.liftPct >= 0;
    final liftPrefix = liftPositive ? '+' : '';

    return _SectionCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _SectionHeader(
            icon: Icons.campaign_outlined,
            title: 'Discovery Nudge Funnel',
            subtitle: 'Treatment click-through and conversion lift vs. holdout',
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _MetricPill(label: 'Shown: ${summary.totalShown}'),
              _MetricPill(label: 'Clicked: ${summary.totalClicked}'),
              _MetricPill(label: 'Dismissed: ${summary.totalDismissed}'),
              _MetricPill(label: 'Converted: ${summary.totalConverted}'),
              _MetricPill(label: 'CTR: ${summary.ctrPct.toStringAsFixed(1)}%'),
              _MetricPill(
                label:
                    'Treatment: ${summary.treatmentConversionPct.toStringAsFixed(1)}%',
              ),
              _MetricPill(
                label:
                    'Holdout: ${summary.holdoutConversionPct.toStringAsFixed(1)}%',
              ),
              _MetricPill(
                label: 'Lift: $liftPrefix${summary.liftPct.toStringAsFixed(1)}%',
                textColor:
                    liftPositive ? colorScheme.tertiary : colorScheme.error,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Horizontally scrollable 7x24 day-of-week x hour activity heatmap grid.
class ActivityGridSection extends StatelessWidget {
  final ActivityGridReport report;
  final String? selectedFeatureKey;
  final ValueChanged<String?>? onFeatureChanged;
  final List<MaintenanceWindowItem> recommendedWindows;
  final AdminTimeMode timeMode;
  final int localTzOffsetMinutes;
  final bool enabled;

  const ActivityGridSection({
    super.key,
    required this.report,
    this.selectedFeatureKey,
    this.onFeatureChanged,
    this.recommendedWindows = const <MaintenanceWindowItem>[],
    this.timeMode = AdminTimeMode.ops,
    this.localTzOffsetMinutes = 0,
    this.enabled = true,
  });

  static const List<String> _dayLabels = [
    'Sun',
    'Mon',
    'Tue',
    'Wed',
    'Thu',
    'Fri',
    'Sat',
  ];

  static const List<(String, String)> _featureFilterOptions = [
    ('all', 'All Features'),
    ('bible_reader', 'Bible Reader'),
    ('video_player', 'Video Player'),
    ('video_feed', 'Video Feed'),
    ('shorts', 'Shorts'),
    ('audio_sermons', 'Audio Sermons'),
    ('books', 'Books'),
    ('songs', 'Worship Songs'),
    ('bible_study', 'Bible Study'),
    ('words_feed', 'Daily Words'),
    ('sermon_rag', 'Ask Sermons AI'),
  ];

  static String _featureLabel(String key) {
    for (final option in _featureFilterOptions) {
      if (option.$1 == key) return option.$2;
    }
    return key;
  }

  String _resolveTzLabel() {
    if (report.timeBasis == 'user_local' ||
        timeMode == AdminTimeMode.userLocal) {
      return 'Local Time';
    }
    final offset = report.tzOffsetMinutes ??
        timeMode.resolveOffsetMinutes(localTzOffsetMinutes);
    return formatUtcOffset(offset);
  }

  Set<(int, int)> _buildMaintCellSet() {
    final result = <(int, int)>{};
    for (final w in recommendedWindows) {
      final dow = ((w.dow % 7) + 7) % 7;
      final h1 = ((w.startHour % 24) + 24) % 24;
      result.add((dow, h1));
      if (h1 < 23) {
        result.add((dow, h1 + 1));
      } else {
        result.add(((dow + 1) % 7, 0));
      }
    }
    return result;
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final cellLookup = <(int, int), ActivityGridCell>{
      for (final cell in report.cells) (cell.dow, cell.hour): cell,
    };
    final maintCells = _buildMaintCellSet();
    final tzLabel = _resolveTzLabel();
    final effectiveSelected = (selectedFeatureKey == null ||
            selectedFeatureKey!.trim().isEmpty)
        ? 'all'
        : selectedFeatureKey!.trim();

    final filterOptions = <(String, String)>[
      ..._featureFilterOptions,
      if (!_featureFilterOptions.any((o) => o.$1 == effectiveSelected))
        (effectiveSelected, effectiveSelected),
    ];

    final subtitle = maintCells.isNotEmpty
        ? 'Green-outlined cells mark recommended maintenance windows · $tzLabel'
        : 'Tap or hover any hour cell for events, actors & top feature · $tzLabel';

    return _SectionCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeader(
            icon: Icons.grid_on_rounded,
            title: '7×24 Activity Grid',
            subtitle: subtitle,
          ),
          if (onFeatureChanged != null) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
              decoration: BoxDecoration(
                color: tokens.surfaceVariant,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: tokens.surfaceBorder),
              ),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  value: effectiveSelected,
                  isDense: true,
                  dropdownColor: tokens.surface,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: tokens.onSurface,
                  ),
                  iconEnabledColor: tokens.onSurfaceMuted,
                  onChanged: enabled
                      ? (val) {
                          if (val == null) return;
                          onFeatureChanged!(val == 'all' ? null : val);
                        }
                      : null,
                  items: [
                    for (final opt in filterOptions)
                      DropdownMenuItem<String>(
                        value: opt.$1,
                        child: Text(opt.$2),
                      ),
                  ],
                ),
              ),
            ),
          ],
          const SizedBox(height: 12),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const SizedBox(width: 44),
                    for (int hour = 0; hour < 24; hour++)
                      SizedBox(
                        width: 24,
                        child: Text(
                          hour % 3 == 0 ? hour.toString().padLeft(2, '0') : '',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 13,
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 6),
                for (int dow = 0; dow < 7; dow++) ...[
                  Row(
                    children: [
                      SizedBox(
                        width: 44,
                        child: Text(
                          _dayLabels[dow],
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w500,
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ),
                      for (int hour = 0; hour < 24; hour++)
                        _ActivityCellBox(
                          dayLabel: _dayLabels[dow],
                          hour: hour,
                          tzLabel: tzLabel,
                          cell: cellLookup[(dow, hour)],
                          maxEvents: report.maxEvents,
                          isRecommendedMaint: maintCells.contains((dow, hour)),
                          featureLabelResolver: _featureLabel,
                          primaryColor: colorScheme.primary,
                          maintColor: colorScheme.tertiary,
                          emptyColor: tokens.surfaceVariant,
                          borderColor: tokens.surfaceBorder,
                        ),
                    ],
                  ),
                  if (dow < 6) const SizedBox(height: 3),
                ],
              ],
            ),
          ),
          const SizedBox(height: 10),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            runSpacing: 6,
            children: [
              Text(
                'Low',
                style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
              ),
              const SizedBox(width: 6),
              for (final alpha in [0.0, 0.25, 0.5, 0.75, 1.0]) ...[
                Container(
                  width: 14,
                  height: 14,
                  margin: const EdgeInsets.only(right: 4),
                  decoration: BoxDecoration(
                    color: alpha == 0.0
                        ? tokens.surfaceVariant
                        : colorScheme.primary.withValues(alpha: alpha),
                    borderRadius: BorderRadius.circular(3),
                    border: Border.all(color: tokens.surfaceBorder),
                  ),
                ),
              ],
              const SizedBox(width: 2),
              Text(
                'High (peak ${report.maxEvents})',
                style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
              ),
              if (maintCells.isNotEmpty) ...[
                const SizedBox(width: 12),
                Container(
                  width: 14,
                  height: 14,
                  margin: const EdgeInsets.only(right: 5),
                  decoration: BoxDecoration(
                    color: tokens.surfaceVariant,
                    borderRadius: BorderRadius.circular(3),
                    border: Border.all(color: colorScheme.tertiary, width: 1.8),
                  ),
                ),
                Text(
                  'Maint. window',
                  style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

class _ActivityCellBox extends StatelessWidget {
  final String dayLabel;
  final int hour;
  final String tzLabel;
  final ActivityGridCell? cell;
  final int maxEvents;
  final bool isRecommendedMaint;
  final String Function(String key) featureLabelResolver;
  final Color primaryColor;
  final Color maintColor;
  final Color emptyColor;
  final Color borderColor;

  const _ActivityCellBox({
    required this.dayLabel,
    required this.hour,
    required this.tzLabel,
    required this.cell,
    required this.maxEvents,
    required this.isRecommendedMaint,
    required this.featureLabelResolver,
    required this.primaryColor,
    required this.maintColor,
    required this.emptyColor,
    required this.borderColor,
  });

  @override
  Widget build(BuildContext context) {
    final events = cell?.events ?? 0;
    final actors = cell?.uniqueActors ?? 0;
    final topKey = cell?.topFeatureKey;
    final topLabel = topKey != null ? featureLabelResolver(topKey) : null;
    final ratio = maxEvents > 0 ? (events / maxEvents).clamp(0.0, 1.0) : 0.0;
    final fillColor = events == 0
        ? emptyColor
        : primaryColor.withValues(alpha: 0.18 + (0.82 * ratio));

    final parts = <String>[
      '$dayLabel ${hour.toString().padLeft(2, '0')}:00 $tzLabel',
      '$events events',
      '$actors actors',
      if (topKey != null && topLabel != null)
        topLabel == topKey ? 'Top: $topKey' : 'Top: $topLabel ($topKey)',
      if (isRecommendedMaint) 'Recommended maintenance window',
    ];
    final message = parts.join(' · ');

    return Semantics(
      label: message,
      button: true,
      child: Tooltip(
        message: message,
        child: GestureDetector(
          onTap: () {
            ScaffoldMessenger.of(context)
              ..hideCurrentSnackBar()
              ..showSnackBar(SnackBar(content: Text(message)));
          },
          child: Container(
            width: 21,
            height: 21,
            margin: const EdgeInsets.symmetric(horizontal: 1.5),
            decoration: BoxDecoration(
              color: fillColor,
              borderRadius: BorderRadius.circular(4),
              border: Border.all(
                color: isRecommendedMaint ? maintColor : borderColor,
                width: isRecommendedMaint ? 1.8 : 0.5,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
