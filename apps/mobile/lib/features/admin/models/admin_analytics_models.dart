import 'package:flutter/foundation.dart';

export 'usage_trends_models.dart';

int _toInt(dynamic value) => (value as num?)?.toInt() ?? 0;

double _toDouble(dynamic value) => (value as num?)?.toDouble() ?? 0.0;

double? _toNullableDouble(dynamic value) => (value as num?)?.toDouble();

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
      platform: _toStr(json['platform'], 'android'),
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
      platform: _toStr(json['platform'], 'android'),
      generatedAt: _toStr(json['generatedAt']),
      settings: settings,
    );
  }
}

/// Single day-of-week x hour bucket in the 7x24 activity grid.
@immutable
class ActivityGridCell {
  final int dow;
  final int hour;
  final int events;
  final int uniqueActors;
  final String? topFeatureKey;

  const ActivityGridCell({
    required this.dow,
    required this.hour,
    required this.events,
    required this.uniqueActors,
    this.topFeatureKey,
  });

  factory ActivityGridCell.fromJson(Map<String, dynamic> json) {
    final rawTop = json['topFeatureKey'];
    final topFeature =
        rawTop is String && rawTop.trim().isNotEmpty ? rawTop.trim() : null;
    return ActivityGridCell(
      dow: _toInt(json['dow']),
      hour: _toInt(json['hour']),
      events: _toInt(json['events']),
      uniqueActors: _toInt(json['uniqueActors']),
      topFeatureKey: topFeature,
    );
  }
}

/// Response payload from `/api/admin/analytics/activity-grid`.
@immutable
class ActivityGridReport {
  final int days;
  final String platform;
  final int? tzOffsetMinutes;
  final String? timeBasis;
  final String? featureKey;
  final String generatedAt;
  final int maxEvents;
  final List<ActivityGridCell> cells;

  const ActivityGridReport({
    required this.days,
    required this.platform,
    this.tzOffsetMinutes,
    this.timeBasis,
    this.featureKey,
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
    final rawFeature = json['featureKey'];
    final featureKey = rawFeature is String && rawFeature.trim().isNotEmpty
        ? rawFeature.trim()
        : null;

    return ActivityGridReport(
      days: _toInt(json['days']),
      platform: _toStr(json['platform'], 'android'),
      tzOffsetMinutes: (json['tzOffsetMinutes'] as num?)?.toInt(),
      timeBasis: json['timeBasis'] is String ? json['timeBasis'] as String : null,
      featureKey: featureKey,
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
      platform: _toStr(json['platform'], 'android'),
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

/// Per-source vector search retrieval quality and latency metrics.
@immutable
class VectorSourceMetric {
  final String source;
  final String label;
  final String namespace;
  final int searches;
  final int zeroResultCount;
  final double zeroResultRatePct;
  final int degradedCount;
  final double degradedRatePct;
  final int avgLatencyMs;
  final double? avgTopScore;

  const VectorSourceMetric({
    required this.source,
    required this.label,
    required this.namespace,
    required this.searches,
    required this.zeroResultCount,
    required this.zeroResultRatePct,
    required this.degradedCount,
    required this.degradedRatePct,
    required this.avgLatencyMs,
    this.avgTopScore,
  });

  factory VectorSourceMetric.fromJson(Map<String, dynamic> json) {
    return VectorSourceMetric(
      source: _toStr(json['source']),
      label: _toStr(json['label']),
      namespace: _toStr(json['namespace']),
      searches: _toInt(json['searches']),
      zeroResultCount: _toInt(json['zeroResultCount']),
      zeroResultRatePct: _toDouble(json['zeroResultRatePct']),
      degradedCount: _toInt(json['degradedCount']),
      degradedRatePct: _toDouble(json['degradedRatePct']),
      avgLatencyMs: _toInt(json['avgLatencyMs']),
      avgTopScore: _toNullableDouble(json['avgTopScore']),
    );
  }
}

/// Per-model LLM call volume, reliability, latency, and token metrics.
@immutable
class LlmModelMetric {
  final String model;
  final int calls;
  final int successCount;
  final double successRatePct;
  final int avgLatencyMs;
  final int p95LatencyMs;
  final int totalTokens;

  const LlmModelMetric({
    required this.model,
    required this.calls,
    required this.successCount,
    required this.successRatePct,
    required this.avgLatencyMs,
    required this.p95LatencyMs,
    required this.totalTokens,
  });

  factory LlmModelMetric.fromJson(Map<String, dynamic> json) {
    return LlmModelMetric(
      model: _toStr(json['model']),
      calls: _toInt(json['calls']),
      successCount: _toInt(json['successCount']),
      successRatePct: _toDouble(json['successRatePct']),
      avgLatencyMs: _toInt(json['avgLatencyMs']),
      p95LatencyMs: _toInt(json['p95LatencyMs']),
      totalTokens: _toInt(json['totalTokens']),
    );
  }
}

/// Aggregated vector search quality, click-through, and reformulation metrics.
@immutable
class VectorSearchSummary {
  final int totalSearches;
  final int zeroResultCount;
  final double zeroResultRatePct;
  final int degradedCount;
  final double degradedRatePct;
  final double cacheHitRatePct;
  final int avgLatencyMs;
  final int p50LatencyMs;
  final int p95LatencyMs;
  final double? avgTopScore;
  final int totalResultClicks;
  final double ctrPct;
  final double? avgClickedRank;
  final int reformulationCount;
  final double reformulationRatePct;
  final List<VectorSourceMetric> bySource;

  const VectorSearchSummary({
    required this.totalSearches,
    required this.zeroResultCount,
    required this.zeroResultRatePct,
    required this.degradedCount,
    required this.degradedRatePct,
    required this.cacheHitRatePct,
    required this.avgLatencyMs,
    required this.p50LatencyMs,
    required this.p95LatencyMs,
    this.avgTopScore,
    required this.totalResultClicks,
    required this.ctrPct,
    this.avgClickedRank,
    required this.reformulationCount,
    required this.reformulationRatePct,
    required this.bySource,
  });

  const VectorSearchSummary.empty()
      : totalSearches = 0,
        zeroResultCount = 0,
        zeroResultRatePct = 0,
        degradedCount = 0,
        degradedRatePct = 0,
        cacheHitRatePct = 0,
        avgLatencyMs = 0,
        p50LatencyMs = 0,
        p95LatencyMs = 0,
        avgTopScore = null,
        totalResultClicks = 0,
        ctrPct = 0,
        avgClickedRank = null,
        reformulationCount = 0,
        reformulationRatePct = 0,
        bySource = const <VectorSourceMetric>[];

  factory VectorSearchSummary.fromJson(Map<String, dynamic> json) {
    final rawSources = json['bySource'];
    final bySource = rawSources is List
        ? rawSources
            .whereType<Map>()
            .map(
              (e) => VectorSourceMetric.fromJson(Map<String, dynamic>.from(e)),
            )
            .toList(growable: false)
        : const <VectorSourceMetric>[];

    return VectorSearchSummary(
      totalSearches: _toInt(json['totalSearches']),
      zeroResultCount: _toInt(json['zeroResultCount']),
      zeroResultRatePct: _toDouble(json['zeroResultRatePct']),
      degradedCount: _toInt(json['degradedCount']),
      degradedRatePct: _toDouble(json['degradedRatePct']),
      cacheHitRatePct: _toDouble(json['cacheHitRatePct']),
      avgLatencyMs: _toInt(json['avgLatencyMs']),
      p50LatencyMs: _toInt(json['p50LatencyMs']),
      p95LatencyMs: _toInt(json['p95LatencyMs']),
      avgTopScore: _toNullableDouble(json['avgTopScore']),
      totalResultClicks: _toInt(json['totalResultClicks']),
      ctrPct: _toDouble(json['ctrPct']),
      avgClickedRank: _toNullableDouble(json['avgClickedRank']),
      reformulationCount: _toInt(json['reformulationCount']),
      reformulationRatePct: _toDouble(json['reformulationRatePct']),
      bySource: bySource,
    );
  }
}

/// Aggregated LLM call reliability, latency, and token usage metrics.
@immutable
class LlmCallsSummary {
  final int totalCalls;
  final double successRatePct;
  final double cacheHitRatePct;
  final double fallbackRatePct;
  final double errorRatePct;
  final int avgLatencyMs;
  final int p50LatencyMs;
  final int p95LatencyMs;
  final int totalPromptTokens;
  final int totalCompletionTokens;
  final int totalTokens;
  final double queryChangedRatePct;
  final List<LlmModelMetric> byModel;

  const LlmCallsSummary({
    required this.totalCalls,
    required this.successRatePct,
    required this.cacheHitRatePct,
    required this.fallbackRatePct,
    required this.errorRatePct,
    required this.avgLatencyMs,
    required this.p50LatencyMs,
    required this.p95LatencyMs,
    required this.totalPromptTokens,
    required this.totalCompletionTokens,
    required this.totalTokens,
    required this.queryChangedRatePct,
    required this.byModel,
  });

  const LlmCallsSummary.empty()
      : totalCalls = 0,
        successRatePct = 0,
        cacheHitRatePct = 0,
        fallbackRatePct = 0,
        errorRatePct = 0,
        avgLatencyMs = 0,
        p50LatencyMs = 0,
        p95LatencyMs = 0,
        totalPromptTokens = 0,
        totalCompletionTokens = 0,
        totalTokens = 0,
        queryChangedRatePct = 0,
        byModel = const <LlmModelMetric>[];

  factory LlmCallsSummary.fromJson(Map<String, dynamic> json) {
    final rawModels = json['byModel'];
    final byModel = rawModels is List
        ? rawModels
            .whereType<Map>()
            .map((e) => LlmModelMetric.fromJson(Map<String, dynamic>.from(e)))
            .toList(growable: false)
        : const <LlmModelMetric>[];

    return LlmCallsSummary(
      totalCalls: _toInt(json['totalCalls']),
      successRatePct: _toDouble(json['successRatePct']),
      cacheHitRatePct: _toDouble(json['cacheHitRatePct']),
      fallbackRatePct: _toDouble(json['fallbackRatePct']),
      errorRatePct: _toDouble(json['errorRatePct']),
      avgLatencyMs: _toInt(json['avgLatencyMs']),
      p50LatencyMs: _toInt(json['p50LatencyMs']),
      p95LatencyMs: _toInt(json['p95LatencyMs']),
      totalPromptTokens: _toInt(json['totalPromptTokens']),
      totalCompletionTokens: _toInt(json['totalCompletionTokens']),
      totalTokens: _toInt(json['totalTokens']),
      queryChangedRatePct: _toDouble(json['queryChangedRatePct']),
      byModel: byModel,
    );
  }
}

/// Response payload from `/api/admin/analytics/ai-search-quality`.
@immutable
class AiSearchQualityReport {
  final int days;
  final String platform;
  final String generatedAt;
  final VectorSearchSummary vectorSearch;
  final LlmCallsSummary llmCalls;

  const AiSearchQualityReport({
    required this.days,
    required this.platform,
    required this.generatedAt,
    required this.vectorSearch,
    required this.llmCalls,
  });

  bool get isEmpty =>
      vectorSearch.totalSearches == 0 && llmCalls.totalCalls == 0;

  factory AiSearchQualityReport.fromJson(Map<String, dynamic> json) {
    final rawVector = json['vectorSearch'];
    final vectorSearch = rawVector is Map
        ? VectorSearchSummary.fromJson(Map<String, dynamic>.from(rawVector))
        : const VectorSearchSummary.empty();

    final rawLlm = json['llmCalls'];
    final llmCalls = rawLlm is Map
        ? LlmCallsSummary.fromJson(Map<String, dynamic>.from(rawLlm))
        : const LlmCallsSummary.empty();

    return AiSearchQualityReport(
      days: _toInt(json['days']),
      platform: _toStr(json['platform'], 'android'),
      generatedAt: _toStr(json['generatedAt']),
      vectorSearch: vectorSearch,
      llmCalls: llmCalls,
    );
  }
}
