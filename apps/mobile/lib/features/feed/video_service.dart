import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/api/api_client.dart';
import '../../core/models/video.dart';
import '../../core/models/short.dart';

class VideoService extends ChangeNotifier {
  static final VideoService _instance = VideoService._internal();
  factory VideoService() => _instance;
  VideoService._internal({Dio? dio}) : _dio = dio ?? ApiClient().dio {
    _loadCachedFeed();
  }

  @visibleForTesting
  VideoService.forTesting({Dio? dio, bool loadCache = false})
      : _dio = dio ?? ApiClient().dio {
    if (loadCache) {
      _loadCachedFeed();
    }
  }

  final Dio _dio;
  List<Video> _videos = [];
  bool _isLoading = false;
  bool _hasMore = true;
  int _offset = 0;
  final int _limit = 25;
  int _requestGeneration = 0;
  String? _errorMessage;

  String? _selectedCategory;
  String? _selectedChannelId;
  Set<String> _subscribedChannelIds = {};
  bool _onlySubscribed = true;

  Future<void> _loadCachedFeed() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final cachedJson = prefs.getString('ct_cached_home_feed');
      if (cachedJson != null && _videos.isEmpty) {
        final List<dynamic> list = jsonDecode(cachedJson);
        _videos = list
            .whereType<Map<String, dynamic>>()
            .where((json) => !Short.isShort(json))
            .map((v) => Video.fromJson(v))
            .where((v) => v.type?.toUpperCase() != 'SHORT')
            .toList();
        notifyListeners();
      }
    } catch (_) {}
  }

  Future<void> _saveCachedFeed(List<Video> videos) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final jsonStr = jsonEncode(videos.take(25).map((v) => v.toJson()).toList());
      await prefs.setString('ct_cached_home_feed', jsonStr);
    } catch (_) {}
  }

  List<Video> get videos => _videos;
  bool get isLoading => _isLoading;
  bool get hasMore => _hasMore;
  String? get errorMessage => _errorMessage;
  String? get selectedCategory => _selectedCategory;
  String? get selectedChannelId => _selectedChannelId;
  bool get onlySubscribed => _onlySubscribed;

  void updateSubscribedChannelIds(Set<String> ids, {bool triggerRefresh = false}) {
    final changed = !setEquals(_subscribedChannelIds, ids);
    _subscribedChannelIds = Set.from(ids);
    if (changed) {
      if (_onlySubscribed) {
        if (_subscribedChannelIds.isEmpty) {
          _requestGeneration++;
          _videos = [];
          _hasMore = false;
          _isLoading = false;
          _errorMessage = null;
          notifyListeners();
        } else {
          _videos.removeWhere((v) => !_subscribedChannelIds.contains(v.channelId));
          if (triggerRefresh || _videos.isEmpty) {
            refreshVideos();
          } else {
            notifyListeners();
          }
        }
      }
    } else if (triggerRefresh && _onlySubscribed && _subscribedChannelIds.isNotEmpty) {
      refreshVideos();
    }
  }

  void setFilter({String? category, String? channelId, bool? onlySubscribed}) {
    _selectedCategory = category;
    _selectedChannelId = channelId;
    if (onlySubscribed != null) {
      _onlySubscribed = onlySubscribed;
    }
    refreshVideos();
  }

  Future<void> refreshVideos() async {
    _requestGeneration++;
    _offset = 0;
    _hasMore = true;
    _errorMessage = null;
    if ((_selectedCategory != null && _selectedCategory != 'All') ||
        (_selectedChannelId != null && _selectedChannelId!.isNotEmpty)) {
      _videos = [];
    }
    await fetchVideos(forceRefresh: true);
  }

  Future<void> fetchVideos({bool forceRefresh = false}) async {
    if (!forceRefresh && (_isLoading || !_hasMore)) return;
    if (forceRefresh && !_hasMore) {
      _hasMore = true;
    }

    final reqGen = ++_requestGeneration;
    final requestOffset = _offset;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final Map<String, dynamic> queryParams = {
        'limit': _limit,
        'offset': requestOffset,
        'type': 'VIDEO',
      };

      if (_selectedCategory != null && _selectedCategory != 'All') {
        queryParams['category'] = _selectedCategory;
      }

      if (_selectedChannelId != null && _selectedChannelId!.isNotEmpty) {
        queryParams['channelId'] = _selectedChannelId;
      } else if (_onlySubscribed) {
        if (_subscribedChannelIds.isEmpty) {
          _videos = [];
          _hasMore = false;
          _errorMessage = null;
          return;
        }
        queryParams['channelIds'] = _subscribedChannelIds.join(',');
      }

      dynamic response;
      try {
        response = await _dio.get('/api/videos', queryParameters: queryParams);
      } catch (_) {
        response = await _dio.get('/videos', queryParameters: queryParams);
      }

      if (reqGen != _requestGeneration) return;

      if (response.statusCode == 200 && response.data != null) {
        final dynamic raw = response.data;
        final List<dynamic> list =
            raw is List ? raw : (raw['videos'] ?? raw['data'] ?? []);
        final newVideos = list
            .whereType<Map<String, dynamic>>()
            .where((json) => !Short.isShort(json))
            .map((v) => Video.fromJson(v))
            .where((v) => v.type?.toUpperCase() != 'SHORT')
            .toList();

        if (requestOffset == 0) {
          _videos = newVideos;
          final isUnfilteredHomeFeed =
              (_selectedCategory == null || _selectedCategory == 'All') &&
                  (_selectedChannelId == null || _selectedChannelId!.isEmpty);
          if (isUnfilteredHomeFeed) {
            _saveCachedFeed(newVideos);
          }
        } else {
          _videos.addAll(newVideos);
        }

        _offset += list.length;
        if (list.length < _limit) {
          _hasMore = false;
        }
      }
    } catch (e) {
      if (reqGen != _requestGeneration) return;
      _errorMessage = e.toString();
      debugPrint('Error fetching videos: $e');
    } finally {
      if (reqGen == _requestGeneration) {
        _isLoading = false;
        notifyListeners();
      }
    }
  }
}
