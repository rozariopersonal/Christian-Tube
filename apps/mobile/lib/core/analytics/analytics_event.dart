import 'package:flutter/foundation.dart';

/// Canonical telemetry event types matching backend `ANALYTICS_EVENT_TYPES`.
enum AnalyticsEventType {
  screenView('screen_view'),
  featureAction('feature_action'),
  settingChange('setting_change'),
  nudgeShown('nudge_shown'),
  nudgeClicked('nudge_clicked'),
  nudgeDismissed('nudge_dismissed'),
  vectorSearch('vector_search'),
  llmCall('llm_call');

  final String value;
  const AnalyticsEventType(this.value);
}

/// Immutable client telemetry event matching backend `IngestEventItemDto`.
@immutable
class AnalyticsEvent {
  final String eventType;
  final String? featureKey;
  final String? actionName;
  final String? screenName;
  final String? route;
  final String? settingKey;
  final String? settingValue;
  final String? previousValue;
  final bool? isDefaultValue;
  final int? durationMs;
  final String? sessionId;

  /// Version installed when captured; absent on events persisted by older builds.
  final String? appVersion;
  final Map<String, dynamic>? metadata;
  final String clientTimestamp;

  const AnalyticsEvent({
    required this.eventType,
    this.featureKey,
    this.actionName,
    this.screenName,
    this.route,
    this.settingKey,
    this.settingValue,
    this.previousValue,
    this.isDefaultValue,
    this.durationMs,
    this.sessionId,
    this.appVersion,
    this.metadata,
    required this.clientTimestamp,
  });

  Map<String, dynamic> toJson() {
    return <String, dynamic>{
      'eventType': eventType,
      if (featureKey != null) 'featureKey': featureKey,
      if (actionName != null) 'actionName': actionName,
      if (screenName != null) 'screenName': screenName,
      if (route != null) 'route': route,
      if (settingKey != null) 'settingKey': settingKey,
      if (settingValue != null) 'settingValue': settingValue,
      if (previousValue != null) 'previousValue': previousValue,
      if (isDefaultValue != null) 'isDefaultValue': isDefaultValue,
      if (durationMs != null) 'durationMs': durationMs,
      if (sessionId != null) 'sessionId': sessionId,
      if (appVersion != null) 'appVersion': appVersion,
      if (metadata != null) 'metadata': metadata,
      'clientTimestamp': clientTimestamp,
    };
  }

  factory AnalyticsEvent.fromJson(Map<String, dynamic> json) {
    final rawMeta = json['metadata'];
    final rawVersion = json['appVersion'];
    return AnalyticsEvent(
      eventType: json['eventType']?.toString() ?? 'unknown',
      featureKey: json['featureKey'] as String?,
      actionName: json['actionName'] as String?,
      screenName: json['screenName'] as String?,
      route: json['route'] as String?,
      settingKey: json['settingKey'] as String?,
      settingValue: json['settingValue'] as String?,
      previousValue: json['previousValue'] as String?,
      isDefaultValue: json['isDefaultValue'] as bool?,
      durationMs: (json['durationMs'] as num?)?.toInt(),
      sessionId: json['sessionId'] as String?,
      appVersion: rawVersion is String && rawVersion.trim().isNotEmpty
          ? rawVersion.trim()
          : null,
      metadata: rawMeta is Map
          ? Map<String, dynamic>.from(rawMeta)
          : null,
      clientTimestamp: json['clientTimestamp']?.toString() ??
          DateTime.now().toUtc().toIso8601String(),
    );
  }
}
