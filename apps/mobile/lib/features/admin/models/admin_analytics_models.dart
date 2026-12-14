import 'package:flutter/foundation.dart';

int _toInt(dynamic value) => (value as num?)?.toInt() ?? 0;

double _toDouble(dynamic value) => (value as num?)?.toDouble() ?? 0.0;

String _toStr(dynamic value, [String fallback = '']) =>
    value is String ? value : (value?.toString() ?? fallback);

/// Feature-level adoption, dwell, repeat usage, and hidden-gem metrics.
@immutable
class FeatureHeatmapRow {
  final String featureKey;
  final String label;
  final int activeActors;
  final double adoptionPct;
  final int totalEvents;
  final double eventsPerUser;
  final double avgDwellSec;
  final double repeat7dPct;
  final double hiddenGemScore;
  final double trendDeltaPct;

  const FeatureHeatmapRow({
    required this.featureKey,
    required this.label,
    required this.activeActors,
    required this.adoptionPct,
    required this.totalEvents,
    required this.eventsPerUser,
    required this.avgDwellSec,
    required this.repeat7dPct,
    required this.hiddenGemScore,
    required this.trendDeltaPct,
  });

  factory FeatureHeatmapRow.fromJson(Map<String, dynamic> json) {
    return FeatureHeatmapRow(
      featureKey: _toStr(json['featureKey']),
      label: _toStr(json['label']),
      activeActors: _toInt(json['activeActors']),
      adoptionPct: _toDouble(json['adoptionPct']),
      totalEvents: _toInt(json['totalEvents']),
      eventsPerUser: _toDouble(json['eventsPerUser']),
      avgDwellSec: _toDouble(json['avgDwellSec']),
      repeat7dPct: _toDouble(json['repeat7dPct']),
      hiddenGemScore: _toDouble(json['hiddenGemScore']),
      trendDeltaPct: _toDouble(json['trendDeltaPct']),
    );
  }
}

/// Discovery nudge treatment vs. holdout conversion funnel summary.
@immutable
class NudgeFunnelSummary {
  final int totalShown;
  final int totalClicked;
  final int totalDismissed;
  final int totalConverted;
  final double ctrPct;
  final double treatmentConversionPct;
  final double holdoutConversionPct;
  final double liftPct;

  const NudgeFunnelSummary({
    required this.totalShown,
    required this.totalClicked,
    required this.totalDismissed,
    required this.totalConverted,
    required this.ctrPct,
    required this.treatmentConversionPct,
    required this.holdoutConversionPct,
    required this.liftPct,
  });

  factory NudgeFunnelSummary.fromJson(Map<String, dynamic> json) {
    return NudgeFunnelSummary(
      totalShown: _toInt(json['totalShown']),
      totalClicked: _toInt(json['totalClicked']),
      totalDismissed: _toInt(json['totalDismissed']),
      totalConverted: _toInt(json['totalConverted']),
      ctrPct: _toDouble(json['ctrPct']),
      treatmentConversionPct: _toDouble(json['treatmentConversionPct']),
      holdoutConversionPct: _toDouble(json['holdoutConversionPct']),
      liftPct: _toDouble(json['liftPct']),
    );
  }
}

/// Top-level feature heatmap response from `/api/admin/analytics/heatmap`.
@immutable
class HeatmapReport {
  final int days;
  final String platform;
  final String generatedAt;
  final int totalActiveActors;
  final int totalEvents;
  final double avgSessionDwellSec;
  final List<FeatureHeatmapRow> features;
  final NudgeFunnelSummary nudgeSummary;

  const HeatmapReport({
    required this.days,
    required this.platform,
    required this.generatedAt,
    required this.totalActiveActors,
    required this.totalEvents,
    required this.avgSessionDwellSec,
    required this.features,
    required this.nudgeSummary,
  });

  factory HeatmapReport.fromJson(Map<String, dynamic> json) {
    final rawFeatures = json['features'];
    final features = rawFeatures is List
        ? rawFeatures
            .whereType<Map>()
            .map((e) => FeatureHeatmapRow.fromJson(Map<String, dynamic>.from(e)))
            .toList(growable: false)
        : const <FeatureHeatmapRow>[];

    final rawNudge = json['nudgeSummary'];
    final nudgeSummary = rawNudge is Map
        ? NudgeFunnelSummary.fromJson(Map<String, dynamic>.from(rawNudge))
        : const NudgeFunnelSummary(
            totalShown: 0,
            totalClicked: 0,
            totalDismissed: 0,
            totalConverted: 0,
            ctrPct: 0,
            treatmentConversionPct: 0,
            holdoutConversionPct: 0,
            liftPct: 0,
          );

    return HeatmapReport(
      days: _toInt(json['days']),
      platform: _toStr(json['platform'], 'all'),
      generatedAt: _toStr(json['generatedAt']),
      totalActiveActors: _toInt(json['totalActiveActors']),
      totalEvents: _toInt(json['totalEvents']),
      avgSessionDwellSec: _toDouble(json['avgSessionDwellSec']),
      features: features,
      nudgeSummary: nudgeSummary,
    );
  }
}

/// Distribution slice for a single setting value.
@immutable
class SettingDistributionItem {
  final String value;
  final int count;
  final double pct;
  final bool isDefault;

  const SettingDistributionItem({
    required this.value,
    required this.count,
    required this.pct,
    required this.isDefault,
  });

  factory SettingDistributionItem.fromJson(Map<String, dynamic> json) {
    return SettingDistributionItem(
      value: _toStr(json['value']),
      count: _toInt(json['count']),
      pct: _toDouble(json['pct']),
      isDefault: json['isDefault'] == true,
    );
  }
}

/// Setting usage, non-default adoption, and toggle-churn metrics.
@immutable
class SettingHeatmapRow {
  final String settingKey;
  final String? defaultValue;
  final int uniqueChangers;
  final int totalChanges;
  final double nonDefaultPct;
  final double toggleChurnPct;
  final List<SettingDistributionItem> distribution;

  const SettingHeatmapRow({
    required this.settingKey,
    required this.defaultValue,
    required this.uniqueChangers,
    required this.totalChanges,
    required this.nonDefaultPct,
    required this.toggleChurnPct,
    required this.distribution,
  });

  factory SettingHeatmapRow.fromJson(Map<String, dynamic> json) {
    final rawDist = json['distribution'];
    final distribution = rawDist is List
        ? rawDist
            .whereType<Map>()
            .map((e) =>
                SettingDistributionItem.fromJson(Map<String, dynamic>.from(e)))
            .toList(growable: false)
        : const <SettingDistributionItem>[];

    return SettingHeatmapRow(
      settingKey: _toStr(json['settingKey']),
      defaultValue: json['defaultValue']?.toString(),
      uniqueChangers: _toInt(json['uniqueChangers']),
      totalChanges: _toInt(json['totalChanges']),
      nonDefaultPct: _toDouble(json['nonDefaultPct']),
      toggleChurnPct: _toDouble(json['toggleChurnPct']),
      distribution: distribution,
    );
  }
}

/// Response payload from `/api/admin/analytics/settings`.
@immutable
class SettingsHeatmapReport {
  final int days;
  final String platform;
  final String generatedAt;
  final List<SettingHeatmapRow> settings;

  const SettingsHeatmapReport({
    required this.days,
    required this.platform,
    required this.generatedAt,
    required this.settings,
  });

  factory SettingsHeatmapReport.fromJson(Map<String, dynamic> json) {
    final rawSettings = json['settings'];
    final settings = rawSettings is List
        ? rawSettings
            .whereType<Map>()
            .map((e) => SettingHeatmapRow.fromJson(Map<String, dynamic>.from(e)))
            .toList(growable: false)
        : const <SettingHeatmapRow>[];

    return SettingsHeatmapReport(
      days: _toInt(json['days']),
      platform: _toStr(json['platform'], 'all'),
      generatedAt: _toStr(json['generatedAt']),
      settings: settings,
    );
  }
}

/// Single UTC day-of-week x hour bucket in the 7x24 activity grid.
@immutable
class ActivityGridCell {
  final int dow;
  final int hour;
  final int events;
  final int uniqueActors;

  const ActivityGridCell({
    required this.dow,
    required this.hour,
    required this.events,
    required this.uniqueActors,
  });

  factory ActivityGridCell.fromJson(Map<String, dynamic> json) {
    return ActivityGridCell(
      dow: _toInt(json['dow']),
      hour: _toInt(json['hour']),
      events: _toInt(json['events']),
      uniqueActors: _toInt(json['uniqueActors']),
    );
  }
}

/// Response payload from `/api/admin/analytics/activity-grid`.
@immutable
class ActivityGridReport {
  final int days;
  final String platform;
  final String generatedAt;
  final int maxEvents;
  final List<ActivityGridCell> cells;

  const ActivityGridReport({
    required this.days,
    required this.platform,
    required this.generatedAt,
    required this.maxEvents,
    required this.cells,
  });

  factory ActivityGridReport.fromJson(Map<String, dynamic> json) {
    final rawCells = json['cells'];
    final cells = rawCells is List
        ? rawCells
            .whereType<Map>()
            .map((e) => ActivityGridCell.fromJson(Map<String, dynamic>.from(e)))
            .toList(growable: false)
        : const <ActivityGridCell>[];

    return ActivityGridReport(
      days: _toInt(json['days']),
      platform: _toStr(json['platform'], 'all'),
      generatedAt: _toStr(json['generatedAt']),
      maxEvents: _toInt(json['maxEvents']),
      cells: cells,
    );
  }
}

/// Response payload from `/api/admin/analytics/hidden-gems`.
@immutable
class HiddenGemsReport {
  final int days;
  final String platform;
  final String generatedAt;
  final int totalActiveActors;
  final List<FeatureHeatmapRow> gems;

  const HiddenGemsReport({
    required this.days,
    required this.platform,
    required this.generatedAt,
    required this.totalActiveActors,
    required this.gems,
  });

  factory HiddenGemsReport.fromJson(Map<String, dynamic> json) {
    final rawGems = json['gems'];
    final gems = rawGems is List
        ? rawGems
            .whereType<Map>()
            .map((e) => FeatureHeatmapRow.fromJson(Map<String, dynamic>.from(e)))
            .toList(growable: false)
        : const <FeatureHeatmapRow>[];

    return HiddenGemsReport(
      days: _toInt(json['days']),
      platform: _toStr(json['platform'], 'all'),
      generatedAt: _toStr(json['generatedAt']),
      totalActiveActors: _toInt(json['totalActiveActors']),
      gems: gems,
    );
  }
}

/// Response payload from `POST /api/admin/analytics/rollup`.
@immutable
class RollupResult {
  final int daysProcessed;
  final int rowsUpserted;

  const RollupResult({
    required this.daysProcessed,
    required this.rowsUpserted,
  });

  factory RollupResult.fromJson(Map<String, dynamic> json) {
    return RollupResult(
      daysProcessed: _toInt(json['daysProcessed']),
      rowsUpserted: _toInt(json['rowsUpserted']),
    );
  }
}
