import 'package:flutter/foundation.dart';

int _parseInt(dynamic value) {
  if (value is num) return value.toInt();
  if (value is String) return int.tryParse(value.trim()) ?? 0;
  return 0;
}

double _parseDouble(dynamic value) {
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value.trim()) ?? 0.0;
  return 0.0;
}

String _parseStr(dynamic value, [String fallback = '']) =>
    value is String ? value : (value?.toString() ?? fallback);

Map<String, dynamic> _asMap(dynamic value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return Map<String, dynamic>.from(value);
  return const <String, dynamic>{};
}

List<T> _parseObjectList<T>(
  dynamic rawList,
  T Function(Map<String, dynamic> json) fromJson,
) {
  if (rawList is! List) return <T>[];
  return rawList
      .whereType<Map>()
      .map((e) => fromJson(Map<String, dynamic>.from(e)))
      .toList(growable: false);
}

/// Timezone perspective used for admin usage-trends and activity-grid queries.
enum AdminTimeMode {
  ops,
  utc,
  userLocal,
}

/// Convenience helpers for formatting offsets and mapping [AdminTimeMode] to API parameters.
extension AdminTimeModeX on AdminTimeMode {
  /// Backend `timeBasis` query parameter (`'ops'` or `'user_local'`).
  String get apiTimeBasis =>
      this == AdminTimeMode.userLocal ? 'user_local' : 'ops';

  /// Effective `tzOffsetMinutes` sent to the backend for the selected mode.
  int resolveOffsetMinutes(int localOffsetMinutes) =>
      this == AdminTimeMode.utc ? 0 : localOffsetMinutes.clamp(-720, 840);

  /// Concise display label for the mode.
  String get shortLabel {
    switch (this) {
      case AdminTimeMode.ops:
        return 'Ops Time';
      case AdminTimeMode.utc:
        return 'UTC';
      case AdminTimeMode.userLocal:
        return 'User Local';
    }
  }

  /// Chip label including the local timezone offset when [AdminTimeMode.ops] is displayed.
  String chipLabel(int localOffsetMinutes) {
    switch (this) {
      case AdminTimeMode.ops:
        final short = formatUtcOffsetShort(localOffsetMinutes);
        return short == 'UTC' ? 'Ops (UTC)' : 'Ops ($short)';
      case AdminTimeMode.utc:
        return 'UTC';
      case AdminTimeMode.userLocal:
        return 'User Local';
    }
  }
}

/// Formats a minute offset as `UTC`, `UTC+HH:MM`, or `UTC-HH:MM`.
String formatUtcOffset(int offsetMinutes) {
  final clamped = offsetMinutes.clamp(-720, 840);
  if (clamped == 0) return 'UTC';
  final sign = clamped > 0 ? '+' : '-';
  final abs = clamped.abs();
  final hh = (abs ~/ 60).toString().padLeft(2, '0');
  final mm = (abs % 60).toString().padLeft(2, '0');
  return 'UTC$sign$hh:$mm';
}

/// Formats a minute offset concisely as `UTC`, `+HH:MM`, or `-HH:MM`.
String formatUtcOffsetShort(int offsetMinutes) {
  final clamped = offsetMinutes.clamp(-720, 840);
  if (clamped == 0) return 'UTC';
  final sign = clamped > 0 ? '+' : '-';
  final abs = clamped.abs();
  final hh = (abs ~/ 60).toString().padLeft(2, '0');
  final mm = (abs % 60).toString().padLeft(2, '0');
  return '$sign$hh:$mm';
}

/// Observed 15-minute traffic and the historical comparison for that period.
@immutable
class LivePulseData {
  final int activeActorsLast15m;
  final double typicalActorsForSlot;
  final String status;
  final String? dataStatus;
  final bool safeToDeployNow;

  const LivePulseData({
    required this.activeActorsLast15m,
    required this.typicalActorsForSlot,
    required this.status,
    required this.safeToDeployNow,
    this.dataStatus,
  });

  const LivePulseData.empty()
      : activeActorsLast15m = 0,
        typicalActorsForSlot = 0,
        status = 'insufficient_data',
        dataStatus = 'insufficient_data',
        safeToDeployNow = false;

  bool get hasObservedTraffic =>
      dataStatus == 'observed' &&
      (status == 'quiet' || status == 'normal' ||
          status == 'busy' || status == 'peak');

  factory LivePulseData.fromJson(Map<String, dynamic> json) {
    final rawStatus = _parseStr(json['status'], 'insufficient_data');
    final status = switch (rawStatus) {
      'quiet' || 'normal' || 'busy' || 'peak' => rawStatus,
      _ => 'insufficient_data',
    };
    final rawDataStatus = json['dataStatus'];
    return LivePulseData(
      activeActorsLast15m: _parseInt(json['activeActorsLast15m']),
      typicalActorsForSlot: _parseDouble(json['typicalActorsForSlot']),
      status: status,
      dataStatus: rawDataStatus is String ? rawDataStatus : null,
      safeToDeployNow: json['safeToDeployNow'] == true,
    );
  }
}

@immutable
class UsageTrendsSummary {
  final double avgDau;
  final int wau;
  final int mau;
  final double stickinessPct;
  final int totalSessions;
  final double avgSessionSec;
  final double sessionsPerUserPerDay;
  final double dauTrendDeltaPct;
  final double eventsTrendDeltaPct;
  final LivePulseData livePulse;

  const UsageTrendsSummary({
    required this.avgDau,
    required this.wau,
    required this.mau,
    required this.stickinessPct,
    required this.totalSessions,
    required this.avgSessionSec,
    required this.sessionsPerUserPerDay,
    required this.dauTrendDeltaPct,
    required this.eventsTrendDeltaPct,
    required this.livePulse,
  });

  const UsageTrendsSummary.empty()
      : avgDau = 0,
        wau = 0,
        mau = 0,
        stickinessPct = 0,
        totalSessions = 0,
        avgSessionSec = 0,
        sessionsPerUserPerDay = 0,
        dauTrendDeltaPct = 0,
        eventsTrendDeltaPct = 0,
        livePulse = const LivePulseData.empty();

  factory UsageTrendsSummary.fromJson(Map<String, dynamic> json) {
    final pulseMap = _asMap(json['livePulse']);
    return UsageTrendsSummary(
      avgDau: _parseDouble(json['avgDau']),
      wau: _parseInt(json['wau']),
      mau: _parseInt(json['mau']),
      stickinessPct: _parseDouble(json['stickinessPct']),
      totalSessions: _parseInt(json['totalSessions']),
      avgSessionSec: _parseDouble(json['avgSessionSec']),
      sessionsPerUserPerDay: _parseDouble(json['sessionsPerUserPerDay']),
      dauTrendDeltaPct: _parseDouble(json['dauTrendDeltaPct']),
      eventsTrendDeltaPct: _parseDouble(json['eventsTrendDeltaPct']),
      livePulse: pulseMap.isEmpty
          ? const LivePulseData.empty()
          : LivePulseData.fromJson(pulseMap),
    );
  }
}

/// Single day point in the daily usage series.
@immutable
class DailyUsagePoint {
  final String date;
  final int dau;
  final int newActors;
  final int returningActors;
  final int events;
  final int sessions;
  final double avgSessionSec;
  final double ma7Dau;
  final Map<String, int> byPlatform;

  const DailyUsagePoint({
    required this.date,
    required this.dau,
    required this.newActors,
    required this.returningActors,
    required this.events,
    required this.sessions,
    required this.avgSessionSec,
    required this.ma7Dau,
    required this.byPlatform,
  });

  factory DailyUsagePoint.fromJson(Map<String, dynamic> json) {
    final rawPlatforms = _asMap(json['byPlatform']);
    final byPlatform = <String, int>{
      for (final entry in rawPlatforms.entries)
        entry.key: _parseInt(entry.value),
    };
    return DailyUsagePoint(
      date: _parseStr(json['date']),
      dau: _parseInt(json['dau']),
      newActors: _parseInt(json['newActors']),
      returningActors: _parseInt(json['returningActors']),
      events: _parseInt(json['events']),
      sessions: _parseInt(json['sessions']),
      avgSessionSec: _parseDouble(json['avgSessionSec']),
      ma7Dau: _parseDouble(json['ma7Dau']),
      byPlatform: Map<String, int>.unmodifiable(byPlatform),
    );
  }
}

/// Recommended 2-hour low-traffic maintenance deployment window.
@immutable
class MaintenanceWindowItem {
  final int rank;
  final int dow;
  final int startHour;
  final int endHour;
  final String utcLabel;
  final String localLabel;
  final double avgActiveActors;
  final double pctOfDailyPeak;
  final String risk;

  const MaintenanceWindowItem({
    required this.rank,
    required this.dow,
    required this.startHour,
    required this.endHour,
    required this.utcLabel,
    required this.localLabel,
    required this.avgActiveActors,
    required this.pctOfDailyPeak,
    required this.risk,
  });

  factory MaintenanceWindowItem.fromJson(Map<String, dynamic> json) {
    final rawRisk = _parseStr(json['risk'], 'low');
    final risk = switch (rawRisk) {
      'safe' || 'low' || 'moderate' => rawRisk,
      _ => 'low',
    };
    return MaintenanceWindowItem(
      rank: _parseInt(json['rank']),
      dow: _parseInt(json['dow']),
      startHour: _parseInt(json['startHour']),
      endHour: _parseInt(json['endHour']),
      utcLabel: _parseStr(json['utcLabel']),
      localLabel: _parseStr(json['localLabel']),
      avgActiveActors: _parseDouble(json['avgActiveActors']),
      pctOfDailyPeak: _parseDouble(json['pctOfDailyPeak']),
      risk: risk,
    );
  }
}

/// High-traffic 2-hour peak window to avoid for deployments.
@immutable
class PeakWindowItem {
  final int dow;
  final int startHour;
  final int endHour;
  final String localLabel;
  final double avgActiveActors;
  final double pctOfDailyPeak;

  const PeakWindowItem({
    required this.dow,
    required this.startHour,
    required this.endHour,
    required this.localLabel,
    required this.avgActiveActors,
    required this.pctOfDailyPeak,
  });

  factory PeakWindowItem.fromJson(Map<String, dynamic> json) {
    return PeakWindowItem(
      dow: _parseInt(json['dow']),
      startHour: _parseInt(json['startHour']),
      endHour: _parseInt(json['endHour']),
      localLabel: _parseStr(json['localLabel']),
      avgActiveActors: _parseDouble(json['avgActiveActors']),
      pctOfDailyPeak: _parseDouble(json['pctOfDailyPeak']),
    );
  }
}

/// Top feature summary inside a daypart breakdown row.
@immutable
class DaypartTopFeature {
  final String featureKey;
  final String label;
  final double sharePct;

  const DaypartTopFeature({
    required this.featureKey,
    required this.label,
    required this.sharePct,
  });

  factory DaypartTopFeature.fromJson(Map<String, dynamic> json) {
    return DaypartTopFeature(
      featureKey: _parseStr(json['featureKey']),
      label: _parseStr(json['label']),
      sharePct: _parseDouble(json['sharePct']),
    );
  }
}

/// Usage breakdown for one of the 5 devotional dayparts.
@immutable
class DaypartBreakdownItem {
  final String key;
  final String label;
  final int events;
  final int uniqueActors;
  final double sharePct;
  final List<DaypartTopFeature> topFeatures;

  const DaypartBreakdownItem({
    required this.key,
    required this.label,
    required this.events,
    required this.uniqueActors,
    required this.sharePct,
    required this.topFeatures,
  });

  factory DaypartBreakdownItem.fromJson(Map<String, dynamic> json) {
    return DaypartBreakdownItem(
      key: _parseStr(json['key']),
      label: _parseStr(json['label']),
      events: _parseInt(json['events']),
      uniqueActors: _parseInt(json['uniqueActors']),
      sharePct: _parseDouble(json['sharePct']),
      topFeatures: _parseObjectList(
        json['topFeatures'],
        DaypartTopFeature.fromJson,
      ),
    );
  }
}

/// Weekday vs. Saturday vs. Sunday comparison metrics.
@immutable
class WeekdayVsWeekendData {
  final double weekdayAvgDau;
  final double saturdayAvgDau;
  final double sundayAvgDau;
  final double sundayLiftPct;
  final double weekdayAvgEvents;
  final double weekendAvgEvents;

  const WeekdayVsWeekendData({
    required this.weekdayAvgDau,
    required this.saturdayAvgDau,
    required this.sundayAvgDau,
    required this.sundayLiftPct,
    required this.weekdayAvgEvents,
    required this.weekendAvgEvents,
  });

  const WeekdayVsWeekendData.empty()
      : weekdayAvgDau = 0,
        saturdayAvgDau = 0,
        sundayAvgDau = 0,
        sundayLiftPct = 0,
        weekdayAvgEvents = 0,
        weekendAvgEvents = 0;

  factory WeekdayVsWeekendData.fromJson(Map<String, dynamic> json) {
    return WeekdayVsWeekendData(
      weekdayAvgDau: _parseDouble(json['weekdayAvgDau']),
      saturdayAvgDau: _parseDouble(json['saturdayAvgDau']),
      sundayAvgDau: _parseDouble(json['sundayAvgDau']),
      sundayLiftPct: _parseDouble(json['sundayLiftPct']),
      weekdayAvgEvents: _parseDouble(json['weekdayAvgEvents']),
      weekendAvgEvents: _parseDouble(json['weekendAvgEvents']),
    );
  }
}

/// Period-over-period feature momentum and peak daypart.
@immutable
class FeatureTrendItem {
  final String featureKey;
  final String label;
  final int currentEvents;
  final int previousEvents;
  final double trendDeltaPct;
  final String peakDaypart;
  final List<int> dailySparkline;

  const FeatureTrendItem({
    required this.featureKey,
    required this.label,
    required this.currentEvents,
    required this.previousEvents,
    required this.trendDeltaPct,
    required this.peakDaypart,
    required this.dailySparkline,
  });

  factory FeatureTrendItem.fromJson(Map<String, dynamic> json) {
    final rawSpark = json['dailySparkline'];
    final sparkline = rawSpark is List
        ? rawSpark.map(_parseInt).toList(growable: false)
        : const <int>[];
    return FeatureTrendItem(
      featureKey: _parseStr(json['featureKey']),
      label: _parseStr(json['label']),
      currentEvents: _parseInt(json['currentEvents']),
      previousEvents: _parseInt(json['previousEvents']),
      trendDeltaPct: _parseDouble(json['trendDeltaPct']),
      peakDaypart: _parseStr(json['peakDaypart']),
      dailySparkline: sparkline,
    );
  }
}

/// App release adoption, active actors, share, and 7-day rollout trend.
@immutable
class VersionAdoptionItem {
  final String appVersion;
  final String platform;
  final int activeActors;
  final double sharePct;
  final int events;
  final String firstSeenDate;
  final String lastSeenDate;
  final double trend7dPct;

  const VersionAdoptionItem({
    required this.appVersion,
    required this.platform,
    required this.activeActors,
    required this.sharePct,
    required this.events,
    required this.firstSeenDate,
    required this.lastSeenDate,
    required this.trend7dPct,
  });

  factory VersionAdoptionItem.fromJson(Map<String, dynamic> json) {
    return VersionAdoptionItem(
      appVersion: _parseStr(json['appVersion'], 'unknown'),
      platform: _parseStr(json['platform'], 'unknown'),
      activeActors: _parseInt(json['activeActors']),
      sharePct: _parseDouble(json['sharePct']),
      events: _parseInt(json['events']),
      firstSeenDate: _parseStr(json['firstSeenDate']),
      lastSeenDate: _parseStr(json['lastSeenDate']),
      trend7dPct: _parseDouble(json['trend7dPct']),
    );
  }
}

/// Shared distribution bucket model for session duration and weekly return cadence.
@immutable
class BucketShareItem {
  final String key;
  final String label;
  final int count;
  final double sharePct;

  const BucketShareItem({
    required this.key,
    required this.label,
    required this.count,
    required this.sharePct,
  });

  factory BucketShareItem.fromJson(Map<String, dynamic> json) {
    return BucketShareItem(
      key: _parseStr(json['key']),
      label: _parseStr(json['label']),
      count: _parseInt(json['sessions'] ?? json['actors'] ?? json['count']),
      sharePct: _parseDouble(json['sharePct']),
    );
  }
}

/// Full response payload from `/api/admin/analytics/usage-trends`.
@immutable
class UsageTrendsData {
  final int days;
  final String platform;
  final int tzOffsetMinutes;
  final String timeBasis;
  final String generatedAt;
  final UsageTrendsSummary summary;
  final List<DailyUsagePoint> dailySeries;
  final List<MaintenanceWindowItem> recommendedWindows;
  final List<PeakWindowItem> avoidPeaks;
  final List<DaypartBreakdownItem> daypartBreakdown;
  final WeekdayVsWeekendData weekdayVsWeekend;
  final List<FeatureTrendItem> featureTrends;
  final List<VersionAdoptionItem> versionAdoption;
  final List<BucketShareItem> durationBuckets;
  final List<BucketShareItem> returnCadence;

  const UsageTrendsData({
    required this.days,
    required this.platform,
    required this.tzOffsetMinutes,
    required this.timeBasis,
    required this.generatedAt,
    required this.summary,
    required this.dailySeries,
    required this.recommendedWindows,
    required this.avoidPeaks,
    required this.daypartBreakdown,
    required this.weekdayVsWeekend,
    required this.featureTrends,
    required this.versionAdoption,
    required this.durationBuckets,
    required this.returnCadence,
  });

  const UsageTrendsData.empty({
    this.days = 30,
    this.platform = 'android',
    this.tzOffsetMinutes = 0,
    this.timeBasis = 'ops',
    this.generatedAt = '',
  })  : summary = const UsageTrendsSummary.empty(),
        dailySeries = const <DailyUsagePoint>[],
        recommendedWindows = const <MaintenanceWindowItem>[],
        avoidPeaks = const <PeakWindowItem>[],
        daypartBreakdown = const <DaypartBreakdownItem>[],
        weekdayVsWeekend = const WeekdayVsWeekendData.empty(),
        featureTrends = const <FeatureTrendItem>[],
        versionAdoption = const <VersionAdoptionItem>[],
        durationBuckets = const <BucketShareItem>[],
        returnCadence = const <BucketShareItem>[];

  /// True when there is no recorded traffic across series, sessions, versions, or features.
  bool get isEmpty =>
      summary.totalSessions == 0 &&
      summary.mau == 0 &&
      summary.avgDau == 0 &&
      dailySeries.every((p) => p.dau == 0 && p.events == 0) &&
      recommendedWindows.isEmpty &&
      featureTrends.isEmpty &&
      versionAdoption.isEmpty;

  factory UsageTrendsData.fromJson(Map<String, dynamic> json) {
    final summaryMap = _asMap(json['summary']);
    final maintMap = _asMap(json['maintenanceWindows']);
    final wvwMap = _asMap(json['weekdayVsWeekend']);
    final depthMap = _asMap(json['sessionDepth']);

    return UsageTrendsData(
      days: _parseInt(json['days']),
      platform: _parseStr(json['platform'], 'android'),
      tzOffsetMinutes: _parseInt(json['tzOffsetMinutes']),
      timeBasis: _parseStr(json['timeBasis'], 'ops'),
      generatedAt: _parseStr(json['generatedAt']),
      summary: summaryMap.isEmpty
          ? const UsageTrendsSummary.empty()
          : UsageTrendsSummary.fromJson(summaryMap),
      dailySeries: _parseObjectList(
        json['dailySeries'],
        DailyUsagePoint.fromJson,
      ),
      recommendedWindows: _parseObjectList(
        maintMap['recommended'],
        MaintenanceWindowItem.fromJson,
      ),
      avoidPeaks: _parseObjectList(
        maintMap['avoidPeaks'],
        PeakWindowItem.fromJson,
      ),
      daypartBreakdown: _parseObjectList(
        json['daypartBreakdown'],
        DaypartBreakdownItem.fromJson,
      ),
      weekdayVsWeekend: wvwMap.isEmpty
          ? const WeekdayVsWeekendData.empty()
          : WeekdayVsWeekendData.fromJson(wvwMap),
      featureTrends: _parseObjectList(
        json['featureTrends'],
        FeatureTrendItem.fromJson,
      ),
      versionAdoption: _parseObjectList(
        json['versionAdoption'],
        VersionAdoptionItem.fromJson,
      ),
      durationBuckets: _parseObjectList(
        depthMap['durationBuckets'],
        BucketShareItem.fromJson,
      ),
      returnCadence: _parseObjectList(
        depthMap['returnCadence'],
        BucketShareItem.fromJson,
      ),
    );
  }
}
