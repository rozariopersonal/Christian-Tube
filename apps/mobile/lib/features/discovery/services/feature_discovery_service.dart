import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';
import '../../../core/api/api_client.dart';
import '../../auth/services/auth_token_store.dart';
import '../models/feature_recommendation.dart';

/// Fetches personalized feature discovery recommendations and reports nudge
/// lifecycle feedback (`shown`, `clicked`, `dismissed`) to the backend.
class FeatureDiscoveryService {
  final ApiClient? _apiClientOverride;
  final Future<String> Function()? _deviceIdProvider;
  final String? _platformOverride;

  ApiClient? _apiClient;
  String? _cachedDeviceId;

  FeatureDiscoveryService({
    ApiClient? apiClient,
    Future<String> Function()? deviceIdProvider,
    String? platformOverride,
  })  : _apiClientOverride = apiClient,
        _deviceIdProvider = deviceIdProvider,
        _platformOverride = platformOverride;

  ApiClient get _client => _apiClientOverride ?? (_apiClient ??= ApiClient());

  Future<String> _resolveDeviceId() async {
    final cached = _cachedDeviceId;
    if (cached != null && cached.isNotEmpty) {
      return cached;
    }
    try {
      final provider = _deviceIdProvider;
      final id = await (provider != null
          ? provider()
          : AuthTokenStore.instance.getOrCreateDeviceId());
      if (id.isNotEmpty) {
        _cachedDeviceId = id;
        return id;
      }
    } catch (_) {}
    final fallback = const Uuid().v4();
    _cachedDeviceId = fallback;
    return fallback;
  }

  String _resolvePlatform() {
    final override = _platformOverride;
    if (override != null && override.isNotEmpty) {
      return override;
    }
    if (kIsWeb) return 'web';
    return defaultTargetPlatform.name.toLowerCase();
  }

  /// Fetches feature discovery recommendations for [surface] (`feed` or
  /// `profile`). Returns an empty treatment result on any network or server
  /// failure so calling surfaces never block or crash.
  Future<RecommendationsResult> fetchRecommendations({
    required String surface,
  }) async {
    try {
      final deviceId = await _resolveDeviceId();
      final platform = _resolvePlatform();
      final response = await _client.dio.get<dynamic>(
        '/api/analytics/recommendations',
        queryParameters: <String, dynamic>{
          'deviceId': deviceId,
          'platform': platform,
          'surface': surface,
        },
      );
      if (response.data is Map) {
        return RecommendationsResult.fromJson(
          Map<String, dynamic>.from(response.data as Map),
        );
      }
    } catch (e) {
      debugPrint('FeatureDiscoveryService fetchRecommendations warning: $e');
    }
    return const RecommendationsResult(
      cohort: 'treatment',
      recommendations: <FeatureRecommendation>[],
    );
  }

  /// Sends nudge lifecycle feedback (`shown`, `clicked`, or `dismissed`) to
  /// the backend. Never throws on network or server errors.
  Future<void> sendFeedback({
    required FeatureRecommendation recommendation,
    required String action,
  }) async {
    try {
      final deviceId = await _resolveDeviceId();
      final platform = _resolvePlatform();
      await _client.dio.post<dynamic>(
        '/api/analytics/nudge-feedback',
        data: <String, dynamic>{
          'nudgeId': recommendation.nudgeId,
          'deviceId': deviceId,
          'platform': platform,
          'featureKey': recommendation.featureKey,
          'action': action,
          'triggerReason': recommendation.triggerReason,
          'cohort': recommendation.cohort,
        },
      );
    } catch (e) {
      debugPrint('FeatureDiscoveryService sendFeedback warning: $e');
    }
  }
}
