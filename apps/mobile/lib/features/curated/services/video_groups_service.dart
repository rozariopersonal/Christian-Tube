import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/api/api_client.dart';
import '../../../core/models/video_group.dart';

class VideoGroupsService extends ChangeNotifier {
  static final VideoGroupsService _instance = VideoGroupsService._internal();
  factory VideoGroupsService() => _instance;

  VideoGroupsService._internal({Dio? dio}) : _dio = dio ?? ApiClient().dio {
    _loadCached();
  }

  @visibleForTesting
  VideoGroupsService.forTesting({Dio? dio}) : _dio = dio ?? ApiClient().dio;

  static const String _cacheKey = 'ct_cached_video_groups';
  final Dio _dio;

  List<VideoGroup> _groups = const [];
  bool _isLoading = false;
  DateTime? _lastFetchedAt;

  List<VideoGroup> get groups => _groups;
  bool get isLoading => _isLoading;

  Future<void> _loadCached() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_cacheKey);
      if (raw == null || raw.isEmpty || _groups.isNotEmpty) return;
      final list = jsonDecode(raw) as List<dynamic>;
      _groups = list
          .whereType<Map<String, dynamic>>()
          .map(VideoGroup.fromJson)
          .toList(growable: false);
      notifyListeners();
    } catch (_) {}
  }

  Future<void> _saveCached(List<VideoGroup> items) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        _cacheKey,
        jsonEncode(items.map((g) => g.toJson()).toList()),
      );
    } catch (_) {}
  }

  Future<List<VideoGroup>> fetchPublicGroups({bool forceRefresh = false}) async {
    if (!forceRefresh &&
        _groups.isNotEmpty &&
        _lastFetchedAt != null &&
        DateTime.now().difference(_lastFetchedAt!).inMinutes < 2) {
      return _groups;
    }
    _isLoading = true;
    notifyListeners();
    try {
      final resp = await _dio.get('/api/video-groups');
      final raw = resp.data;
      final list = raw is List ? raw : (raw['data'] ?? raw['groups'] ?? []);
      _groups = (list as List)
          .whereType<Map<String, dynamic>>()
          .map(VideoGroup.fromJson)
          .toList(growable: false);
      _lastFetchedAt = DateTime.now();
      await _saveCached(_groups);
      return _groups;
    } catch (e) {
      debugPrint('VideoGroupsService fetchPublicGroups error: $e');
      return _groups;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<List<VideoGroup>> fetchAdminGroups() async {
    final resp = await _dio.get('/api/video-groups/admin/all');
    final raw = resp.data;
    final list = raw is List ? raw : (raw['data'] ?? raw['groups'] ?? []);
    return (list as List)
        .whereType<Map<String, dynamic>>()
        .map(VideoGroup.fromJson)
        .toList(growable: false);
  }

  Future<VideoGroup> createGroup({
    required String name,
    String? description,
    String? iconName,
    String? iconColor,
    String? coverUrl,
    int? sortOrder,
  }) async {
    final resp = await _dio.post(
      '/api/video-groups',
      data: {
        'name': name.trim(),
        if (description != null && description.trim().isNotEmpty)
          'description': description.trim(),
        if (iconName != null) 'iconName': iconName,
        if (iconColor != null) 'iconColor': iconColor,
        if (coverUrl != null && coverUrl.trim().isNotEmpty)
          'coverUrl': coverUrl.trim(),
        if (sortOrder != null) 'sortOrder': sortOrder,
      },
    );
    final created = VideoGroup.fromJson(resp.data as Map<String, dynamic>);
    await fetchPublicGroups(forceRefresh: true);
    return created;
  }

  Future<VideoGroup> updateGroup(
    String id, {
    String? name,
    String? description,
    String? iconName,
    String? iconColor,
    String? coverUrl,
    bool? isActive,
    int? sortOrder,
  }) async {
    final resp = await _dio.patch(
      '/api/video-groups/$id',
      data: {
        if (name != null) 'name': name.trim(),
        if (description != null) 'description': description.trim(),
        if (iconName != null) 'iconName': iconName,
        if (iconColor != null) 'iconColor': iconColor,
        if (coverUrl != null) 'coverUrl': coverUrl.trim(),
        if (isActive != null) 'isActive': isActive,
        if (sortOrder != null) 'sortOrder': sortOrder,
      },
    );
    final updated = VideoGroup.fromJson(resp.data as Map<String, dynamic>);
    await fetchPublicGroups(forceRefresh: true);
    return updated;
  }

  Future<void> deleteGroup(String id) async {
    await _dio.delete('/api/video-groups/$id');
    await fetchPublicGroups(forceRefresh: true);
  }
}
