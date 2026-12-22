import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/api/api_client.dart';
import '../../core/models/video.dart';
import '../../core/models/short.dart';
import '../notifications/services/channel_revocations.dart';

class VideoService extends ChangeNotifier {
  static final VideoService _instance = VideoService._internal();
  factory VideoService() => _instance;
  VideoService._internal({Dio? dio}) : _dio = dio ?? ApiClient().dio {
    ChannelRevocations.instance.addListener(_invalidateChannel);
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
  bool _hasRequestedVideos = false;
  String? _errorMessage;
  List<Video> _inProgressVideos = [];
  String? _inProgressKey;
  int _inProgressGeneration = 0;
  DateTime? _inProgressFetchedAt;
  bool _inProgressLoading = false;
  bool _inProgressLookupFailed = false;

  List<Video> get inProgressVideos => List.unmodifiable(_inProgressVideos);
  bool get inProgressLoading => _inProgressLoading;
  bool get inProgressLookupFailed => _inProgressLookupFailed;

  Future<void> loadInProgressVideos(List<String> ids, {bool force = false}) async {
    final unique = ids.where((id) => id.isNotEmpty).toSet().toList();
    final key = jsonEncode(unique);
    final fetchedAt = _inProgressFetchedAt;
    if (!force && key == _inProgressKey &&
        (_inProgressLoading || _inProgressLookupFailed ||
          (fetchedAt != null && DateTime.now().difference(fetchedAt).inSeconds < 60))) return;
    final generation = ++_inProgressGeneration;
    _inProgressKey = key;
    _inProgressLoading = true;
    _inProgressLookupFailed = false;
    _inProgressVideos = [];
    notifyListeners();
    try {
      final videos = <Video>[];
      for (var start = 0; start < unique.length; start += 100) {
        final end = (start + 100 < unique.length) ? start + 100 : unique.length;
        final response = await _dio.post('/api/videos/lookup',
            data: {'videoIds': unique.sublist(start, end)});
        final raw = response.data;
        final List<dynamic> list = raw is List ? raw : (raw['videos'] ?? raw['data'] ?? []);
        videos.addAll(list.whereType<Map>().map(
            (v) => Video.fromJson(Map<String, dynamic>.from(v))));
      }
      if (generation != _inProgressGeneration) return;
      _inProgressVideos = videos;
      _inProgressFetchedAt = DateTime.now();
    } catch (_) {
      if (generation == _inProgressGeneration) _inProgressLookupFailed = true;
    } finally {
      if (generation == _inProgressGeneration) {
        _inProgressLoading = false;
        notifyListeners();
      }
    }
  }

  String? _selectedCategory;
  Set<String> _selectedChannelIds = {};
  Set<String> _selectedGroupIds = {};
  bool _favouriteOnly = false;
  bool _watchLaterOnly = false;
  String _watchStatus = 'all';
  Set<String> _subscribedChannelIds = {};
  bool _onlySubscribed = true;

  void _invalidateChannel() {
    final id = ChannelRevocations.instance.lastChannelId;
    if (id == null) return;
    _requestGeneration++;
    _isLoading = false;
    _offset = 0;
    _hasMore = true;
    _videos = _videos.where((video) => video.channelId != id).toList();
    notifyListeners();
  }

  Future<void> _loadCachedFeed() async {
    final revision = ChannelRevocations.instance.revision;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (revision != ChannelRevocations.instance.revision) return;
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
    final revision = ChannelRevocations.instance.revision;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (revision != ChannelRevocations.instance.revision) return;
      final jsonStr = jsonEncode(videos.take(25).map((v) => v.toJson()).toList());
      await prefs.setString('ct_cached_home_feed', jsonStr);
    } catch (_) {}
  }

  List<Video> get videos => _videos;
  bool get isLoading => _isLoading;
  bool get hasMore => _hasMore;
  String? get errorMessage => _errorMessage;
  String? get selectedCategory => _selectedCategory;
  String? get selectedChannelId =>
      _selectedChannelIds.length == 1 ? _selectedChannelIds.first : null;
  Set<String> get selectedChannelIds => Set.unmodifiable(_selectedChannelIds);
  Set<String> get selectedGroupIds => Set.unmodifiable(_selectedGroupIds);
  bool get favouriteOnly => _favouriteOnly;
  bool get watchLaterOnly => _watchLaterOnly;

  void setWatchLaterOnly(bool value) {
    _watchLaterOnly = value;
    if (value) _favouriteOnly = false;
    notifyListeners();
  }
  String get watchStatus => _watchStatus;
  bool get onlySubscribed => _onlySubscribed;

  /// Exposed for widget/unit test teardown isolation on the singleton.
  @visibleForTesting
  void resetFiltersForTesting() {
    _selectedCategory = null;
    _selectedChannelIds = {};
    _selectedGroupIds = {};
    _favouriteOnly = false;
    _watchLaterOnly = false;
    _watchStatus = 'all';
    _onlySubscribed = true;
    notifyListeners();
  }

  void updateSubscribedChannelIds(Set<String> ids, {bool triggerRefresh = false}) {
    final changed = !setEquals(_subscribedChannelIds, ids);
    _subscribedChannelIds = Set.from(ids);
    if (_selectedChannelIds.isNotEmpty) {
      _selectedChannelIds =
          _selectedChannelIds.intersection(_subscribedChannelIds);
    }
    if (changed) {
      if (_onlySubscribed || _selectedChannelIds.isEmpty) {
        if (_subscribedChannelIds.isEmpty) {
          _videos.removeWhere((v) => v.channelId.isNotEmpty);
          if (triggerRefresh || _videos.isEmpty) {
            refreshVideos();
          } else {
            notifyListeners();
          }
        } else {
          _videos.removeWhere((v) =>
              v.channelId.isNotEmpty &&
              !_subscribedChannelIds.contains(v.channelId));
          if (triggerRefresh || _videos.isEmpty) {
            refreshVideos();
          } else {
            notifyListeners();
          }
        }
      }
    } else if (triggerRefresh && _onlySubscribed && !_hasRequestedVideos) {
      refreshVideos();
    }
  }

  void setFilter({
    String? category,
    String? channelId,
    Set<String>? channelIds,
    Set<String>? groupIds,
    bool? onlySubscribed,
    bool? favouriteOnly,
    String? watchStatus,
  }) {
    _selectedCategory = category;
    if (channelIds != null) {
      _selectedChannelIds = Set.of(channelIds);
    } else if (channelId != null) {
      _selectedChannelIds = channelId.isEmpty ? {} : {channelId};
    } else {
      _selectedChannelIds = {};
    }
    if (groupIds != null) {
      _selectedGroupIds = Set.of(groupIds);
    } else {
      _selectedGroupIds = {};
    }
    if (onlySubscribed != null) {
      _onlySubscribed = onlySubscribed;
    }
    if (favouriteOnly != null) {
      _favouriteOnly = favouriteOnly;
      if (favouriteOnly) _watchLaterOnly = false;
    }
    if (watchStatus != null) {
      _watchStatus = watchStatus;
    }
    refreshVideos();
  }

  void setViewFilters({
    bool? favouriteOnly,
    String? watchStatus,
    Set<String>? channelIds,
    Set<String>? groupIds,
  }) {
    final prevChannels = _selectedChannelIds;
    final prevGroups = _selectedGroupIds;
    if (favouriteOnly != null) {
      _favouriteOnly = favouriteOnly;
      if (favouriteOnly) _watchLaterOnly = false;
    }
    if (watchStatus != null) _watchStatus = watchStatus;
    if (channelIds != null) {
      _selectedChannelIds = Set.of(channelIds);
    }
    if (groupIds != null) {
      _selectedGroupIds = Set.of(groupIds);
    }
    if (!setEquals(prevChannels, _selectedChannelIds) ||
        !setEquals(prevGroups, _selectedGroupIds)) {
      refreshVideos();
    } else {
      notifyListeners();
    }
  }

  void resetAllFilters() {
    final hadSourceFilter =
        _selectedChannelIds.isNotEmpty || _selectedGroupIds.isNotEmpty;
    _selectedCategory = null;
    _selectedChannelIds = {};
    _selectedGroupIds = {};
    _favouriteOnly = false;
    _watchLaterOnly = false;
    _watchStatus = 'all';
    _onlySubscribed = true;
    if (hadSourceFilter) {
      refreshVideos();
    } else {
      notifyListeners();
    }
  }

  Future<void> refreshVideos() async {
    _requestGeneration++;
    _offset = 0;
    _hasMore = true;
    _errorMessage = null;
    if ((_selectedCategory != null && _selectedCategory != 'All') ||
        _selectedChannelIds.isNotEmpty ||
        _selectedGroupIds.isNotEmpty) {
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
    _hasRequestedVideos = true;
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

      if (_selectedChannelIds.isNotEmpty || _selectedGroupIds.isNotEmpty) {
        if (_selectedChannelIds.length == 1 && _selectedGroupIds.isEmpty) {
          queryParams['channelId'] = _selectedChannelIds.first;
        } else if (_selectedChannelIds.isNotEmpty) {
          queryParams['channelIds'] = _selectedChannelIds.join(',');
        }
        if (_selectedGroupIds.isNotEmpty) {
          queryParams['groupIds'] = _selectedGroupIds.join(',');
        }
      } else if (_onlySubscribed) {
        queryParams['channelIds'] = _subscribedChannelIds.isEmpty
            ? '__none__'
            : _subscribedChannelIds.join(',');
        queryParams['includeGroups'] = 'true';
      }

      Response<dynamic> response;
      try {
        response = await _dio.get('/api/videos', queryParameters: queryParams);
      } on DioException catch (e) {
        if (e.response?.statusCode != 404) rethrow;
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
                  _selectedChannelIds.isEmpty &&
                  _selectedGroupIds.isEmpty;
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
      if (requestOffset == 0) _hasRequestedVideos = false;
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
