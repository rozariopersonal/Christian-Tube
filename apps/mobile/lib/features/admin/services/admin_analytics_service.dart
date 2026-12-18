import '../../../core/api/api_client.dart';
import '../models/admin_analytics_models.dart';

/// Client for admin-only analytics heatmap endpoints.
class AdminAnalyticsService {
  final ApiClient _apiClient;

  AdminAnalyticsService({ApiClient? apiClient})
      : _apiClient = apiClient ?? ApiClient();

  Future<HeatmapReport> getHeatmap({
    int days = 30,
    String platform = 'android',
  }) async {
    final encodedPlatform = Uri.encodeQueryComponent(platform);
    final response = await _apiClient.dio.get(
      '/api/admin/analytics/heatmap?days=$days&platform=$encodedPlatform',
    );
    return HeatmapReport.fromJson(_asJsonMap(response.data));
  }

  Future<SettingsHeatmapReport> getSettings({
    int days = 30,
    String platform = 'android',
  }) async {
    final encodedPlatform = Uri.encodeQueryComponent(platform);
    final response = await _apiClient.dio.get(
      '/api/admin/analytics/settings?days=$days&platform=$encodedPlatform',
    );
    return SettingsHeatmapReport.fromJson(_asJsonMap(response.data));
  }

  Future<ActivityGridReport> getActivityGrid({
    int days = 30,
    String platform = 'android',
    int tzOffsetMinutes = 0,
    String timeBasis = 'ops',
    String? featureKey,
  }) async {
    final trimmedFeature = featureKey?.trim();
    final queryParams = <String, String>{
      'days': '$days',
      'platform': platform,
      'tzOffsetMinutes': '$tzOffsetMinutes',
      'timeBasis': timeBasis,
      if (trimmedFeature != null &&
          trimmedFeature.isNotEmpty &&
          trimmedFeature != 'all')
        'featureKey': trimmedFeature,
    };
    final uri = Uri(
      path: '/api/admin/analytics/activity-grid',
      queryParameters: queryParams,
    ).toString();
    final response = await _apiClient.dio.get(uri);
    return ActivityGridReport.fromJson(_asJsonMap(response.data));
  }

  /// Alias for [getActivityGrid] accepting timezone, time-basis, and feature filters.
  Future<ActivityGridReport> fetchActivityGrid({
    int days = 30,
    String platform = 'android',
    int tzOffsetMinutes = 0,
    String timeBasis = 'ops',
    String? featureKey,
  }) =>
      getActivityGrid(
        days: days,
        platform: platform,
        tzOffsetMinutes: tzOffsetMinutes,
        timeBasis: timeBasis,
        featureKey: featureKey,
      );

  /// Fetches usage timing, maintenance windows, trends, versions, and session depth.
  Future<UsageTrendsData> fetchUsageTrends({
    int days = 30,
    String platform = 'android',
    int tzOffsetMinutes = 0,
    String timeBasis = 'ops',
  }) async {
    final uri = Uri(
      path: '/api/admin/analytics/usage-trends',
      queryParameters: <String, String>{
        'days': '$days',
        'platform': platform,
        'tzOffsetMinutes': '$tzOffsetMinutes',
        'timeBasis': timeBasis,
      },
    ).toString();
    final response = await _apiClient.dio.get(uri);
    return UsageTrendsData.fromJson(_asJsonMap(response.data));
  }

  Future<HiddenGemsReport> getHiddenGems({
    int days = 30,
    String platform = 'android',
  }) async {
    final encodedPlatform = Uri.encodeQueryComponent(platform);
    final response = await _apiClient.dio.get(
      '/api/admin/analytics/hidden-gems?days=$days&platform=$encodedPlatform',
    );
    return HiddenGemsReport.fromJson(_asJsonMap(response.data));
  }

  Future<AiSearchQualityReport> fetchAiSearchQuality({
    required int days,
    required String platform,
  }) async {
    final encodedPlatform = Uri.encodeQueryComponent(platform);
    final response = await _apiClient.dio.get(
      '/api/admin/analytics/ai-search-quality?days=$days&platform=$encodedPlatform',
    );
    return AiSearchQualityReport.fromJson(_asJsonMap(response.data));
  }

  Future<RollupResult> runRollup({int days = 30}) async {
    final response = await _apiClient.dio.post(
      '/api/admin/analytics/rollup',
      data: {'days': days},
    );
    return RollupResult.fromJson(_asJsonMap(response.data));
  }

  Map<String, dynamic> _asJsonMap(dynamic data) {
    if (data is Map<String, dynamic>) return data;
    if (data is Map) return Map<String, dynamic>.from(data);
    throw const FormatException('Expected JSON object from admin analytics API');
  }
}
