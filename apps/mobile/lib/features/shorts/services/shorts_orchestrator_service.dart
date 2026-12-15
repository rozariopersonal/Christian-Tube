import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';
import '../../../core/api/api_client.dart';
import '../../../core/models/local_short_item.dart';
import '../../auth/auth_service.dart';
import 'local_shorts_storage.dart';

class ShortsOrchestratorService extends ChangeNotifier {
  static final ShortsOrchestratorService _instance =
      ShortsOrchestratorService._internal();
  factory ShortsOrchestratorService() => _instance;

  late final ApiClient _apiClient;
  final Uuid _uuid = const Uuid();

  List<LocalShortItem> _localShorts = [];
  bool _hasExplicitMutation = false;

  List<LocalShortItem> get localShorts => List.unmodifiable(_localShorts);

  int get activeJobsCount => _localShorts
      .where((s) => s.status == ShortCreationStatus.submitted)
      .length;

  ShortsOrchestratorService._internal() {
    _apiClient = ApiClient();
    _loadFromStorage();
  }

  @visibleForTesting
  ShortsOrchestratorService.forTesting({
    ApiClient? apiClient,
    List<LocalShortItem>? initialItems,
  }) : _apiClient = apiClient ?? ApiClient() {
    if (initialItems != null) {
      _localShorts = List<LocalShortItem>.of(initialItems);
      _hasExplicitMutation = true;
    }
  }

  /// No-op test hook retained for backwards compatibility with widget tests
  /// that clean up after mounting the shorts feed.
  @visibleForTesting
  void cancelRetryLoopForTest() {}

  @visibleForTesting
  void setLocalShortsForTest(List<LocalShortItem> items) {
    _hasExplicitMutation = true;
    _localShorts = List<LocalShortItem>.of(items);
    notifyListeners();
  }

  Future<void> _loadFromStorage() async {
    final loaded = await LocalShortsStorage.loadShorts();
    if (_hasExplicitMutation) return;
    _localShorts = loaded;
    notifyListeners();
  }

  Future<String> createShort({
    required String sourceVideoId,
    required String sourceVideoTitle,
    String? sourceVideoThumbnail,
    String? sourceChannelId,
    String? sourceChannelName,
    String? sourceChannelThumbnail,
    String? language,
    required String title,
    required String creatorName,
    required String creatorEmail,
    required double clipStartTime,
    required double clipEndTime,
    double cropOffsetX = 0.0,
    ShortsFramingMode framingMode = ShortsFramingMode.portrait9x16,
  }) async {
    final duration = (clipEndTime - clipStartTime).clamp(0.0, double.infinity);

    final payload = <String, dynamic>{
      'sourceVideoId': sourceVideoId,
      'sourceVideoTitle': sourceVideoTitle,
      if (sourceVideoThumbnail != null && sourceVideoThumbnail.isNotEmpty)
        'sourceVideoThumbnail': sourceVideoThumbnail,
      if (sourceChannelId != null && sourceChannelId.isNotEmpty)
        'sourceChannelId': sourceChannelId,
      if (sourceChannelName != null && sourceChannelName.isNotEmpty)
        'sourceChannelName': sourceChannelName,
      if (sourceChannelThumbnail != null && sourceChannelThumbnail.isNotEmpty)
        'sourceChannelThumbnail': sourceChannelThumbnail,
      if (language != null && language.isNotEmpty) 'language': language,
      'title': title,
      'creatorName': creatorName,
      'creatorEmail': creatorEmail,
      'clipStartTime': clipStartTime,
      'clipEndTime': clipEndTime,
      'duration': duration,
      'durationSeconds': duration.round(),
      'cropOffsetX': cropOffsetX,
      'framingMode': framingMode.name,
    };

    final res = await _apiClient.dio.post('/shorts/requests', data: payload);

    Map<String, dynamic>? serverMap;
    if (res.data is Map) {
      final raw = Map<String, dynamic>.from(res.data as Map);
      if (raw['request'] is Map) {
        serverMap = Map<String, dynamic>.from(raw['request'] as Map);
      } else if (raw['data'] is Map) {
        serverMap = Map<String, dynamic>.from(raw['data'] as Map);
      } else {
        serverMap = raw;
      }
    }

    final parsedFromServer =
        serverMap != null ? LocalShortItem.fromJson(serverMap) : null;
    final resolvedId = (serverMap?['id'] ?? serverMap?['requestId'])
            ?.toString()
            .trim() ??
        '';
    final itemId = resolvedId.isNotEmpty ? resolvedId : _uuid.v4();

    final item = LocalShortItem(
      id: itemId,
      sourceVideoId: (parsedFromServer?.sourceVideoId.isNotEmpty ?? false)
          ? parsedFromServer!.sourceVideoId
          : sourceVideoId,
      sourceVideoTitle:
          serverMap?['sourceVideoTitle']?.toString().isNotEmpty == true
              ? serverMap!['sourceVideoTitle'].toString()
              : sourceVideoTitle,
      sourceVideoThumbnail:
          parsedFromServer?.sourceVideoThumbnail ?? sourceVideoThumbnail,
      sourceChannelId: parsedFromServer?.sourceChannelId ?? sourceChannelId,
      sourceChannelName:
          parsedFromServer?.sourceChannelName ?? sourceChannelName,
      sourceChannelThumbnail:
          parsedFromServer?.sourceChannelThumbnail ?? sourceChannelThumbnail,
      language: parsedFromServer?.language ?? language,
      title: serverMap?['title']?.toString().isNotEmpty == true
          ? serverMap!['title'].toString()
          : title,
      creatorName: serverMap?['creatorName']?.toString().isNotEmpty == true
          ? serverMap!['creatorName'].toString()
          : creatorName,
      creatorEmail:
          (serverMap?['creatorEmail'] ?? serverMap?['userEmail'])
                      ?.toString()
                      .isNotEmpty ==
                  true
              ? (serverMap?['creatorEmail'] ?? serverMap?['userEmail'])
                  .toString()
              : creatorEmail,
      clipStartTime: serverMap?['clipStartTime'] != null
          ? (serverMap!['clipStartTime'] as num).toDouble()
          : clipStartTime,
      clipEndTime: serverMap?['clipEndTime'] != null
          ? (serverMap!['clipEndTime'] as num).toDouble()
          : clipEndTime,
      duration:
          (serverMap?['duration'] ?? serverMap?['durationSeconds']) != null
              ? ((serverMap!['duration'] ?? serverMap['durationSeconds'])
                      as num)
                  .toDouble()
              : duration,
      cropOffsetX: serverMap?['cropOffsetX'] != null
          ? (serverMap!['cropOffsetX'] as num).toDouble()
          : cropOffsetX,
      framingMode: serverMap?['framingMode'] != null
          ? parsedFromServer!.framingMode
          : framingMode,
      status: LocalShortItem.statusFromApi(serverMap?['status']?.toString()),
      errorMessage: parsedFromServer?.errorMessage,
      youtubeVideoId: parsedFromServer?.youtubeVideoId,
      createdAt: parsedFromServer?.createdAt ?? DateTime.now(),
    );

    _hasExplicitMutation = true;
    _localShorts.removeWhere((existing) => existing.id == item.id);
    _localShorts.insert(0, item);
    await LocalShortsStorage.saveShorts(_localShorts);
    notifyListeners();

    return item.id;
  }

  Future<void> deleteShort(String shortId) async {
    final idx = _localShorts.indexWhere((i) => i.id == shortId);
    final item = idx != -1 ? _localShorts[idx] : null;

    if (item == null || item.status != ShortCreationStatus.published) {
      try {
        await _apiClient.dio.delete('/shorts/requests/$shortId');
      } catch (e) {
        debugPrint('Best-effort delete short request notice ($shortId): $e');
      }
    }

    if (idx != -1) {
      _hasExplicitMutation = true;
      _localShorts.removeAt(idx);
      await LocalShortsStorage.saveShorts(_localShorts);
      notifyListeners();
    }
  }

  Future<void> fetchCloudCreations() async {
    try {
      final user = AuthService.shared?.currentUser;
      final res = await _apiClient.dio.get(
        '/shorts/my-creations',
        queryParameters: {
          if (user?.id != null && user!.id.isNotEmpty) 'userId': user.id,
          if (user?.email != null && user!.email.isNotEmpty) 'email': user.email,
        },
      );

      final dynamic rawData = res.data;
      final List<dynamic>? list = rawData is List
          ? rawData
          : (rawData is Map
              ? (rawData['items'] ??
                  rawData['requests'] ??
                  rawData['creations'] ??
                  rawData['data']) as List<dynamic>?
              : null);

      if (list != null) {
        final seenIds = <String>{};
        final items = <LocalShortItem>[];
        for (final entry in list) {
          if (entry is! Map) continue;
          final item = LocalShortItem.fromJson(
            Map<String, dynamic>.from(entry),
          );
          if (item.id.isNotEmpty && seenIds.add(item.id)) {
            items.add(item);
          }
        }

        items.sort((a, b) => b.createdAt.compareTo(a.createdAt));

        _hasExplicitMutation = true;
        _localShorts = items;
        await LocalShortsStorage.saveShorts(_localShorts);
        notifyListeners();
      }
    } catch (e) {
      debugPrint('Error fetching cloud creations: $e');
    }
  }
}
