import 'package:flutter/foundation.dart';

/// A single personalized feature discovery recommendation returned by the
/// backend discovery endpoint.
@immutable
class FeatureRecommendation {
  final String nudgeId;
  final String featureKey;
  final String title;
  final String subtitle;
  final String ctaLabel;
  final String targetRoute;
  final String iconName;
  final String triggerReason;
  final String cohort;
  final double hiddenGemScore;

  const FeatureRecommendation({
    required this.nudgeId,
    required this.featureKey,
    required this.title,
    required this.subtitle,
    required this.ctaLabel,
    required this.targetRoute,
    required this.iconName,
    required this.triggerReason,
    required this.cohort,
    this.hiddenGemScore = 0.0,
  });

  factory FeatureRecommendation.fromJson(Map<String, dynamic> json) {
    return FeatureRecommendation(
      nudgeId: json['nudgeId'] as String? ?? '',
      featureKey: json['featureKey'] as String? ?? '',
      title: json['title'] as String? ?? '',
      subtitle: json['subtitle'] as String? ?? '',
      ctaLabel: json['ctaLabel'] as String? ?? '',
      targetRoute: json['targetRoute'] as String? ?? '',
      iconName: json['iconName'] as String? ?? 'explore',
      triggerReason: json['triggerReason'] as String? ?? 'curated_starter',
      cohort: json['cohort'] as String? ?? 'treatment',
      hiddenGemScore: (json['hiddenGemScore'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

/// Response wrapper for `GET /api/analytics/recommendations`.
@immutable
class RecommendationsResult {
  final String cohort;
  final List<FeatureRecommendation> recommendations;

  const RecommendationsResult({
    required this.cohort,
    required this.recommendations,
  });

  factory RecommendationsResult.fromJson(Map<String, dynamic> json) {
    final rawList = json['recommendations'];
    final parsed = rawList is List
        ? rawList
            .whereType<Map>()
            .map(
              (item) => FeatureRecommendation.fromJson(
                Map<String, dynamic>.from(item),
              ),
            )
            .toList(growable: false)
        : const <FeatureRecommendation>[];

    return RecommendationsResult(
      cohort: json['cohort'] as String? ?? 'treatment',
      recommendations: List<FeatureRecommendation>.unmodifiable(parsed),
    );
  }
}
