import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/api/api_client.dart';
import '../../../core/models/short.dart';
import '../../../core/services/user_sync_service.dart';
import '../../profile/user_service.dart';
import 'shorts_subscription_filter.dart';

class CommunityShortsController extends ChangeNotifier {
  static const String _cacheKeyAll = 'ct_cached_community_shorts';

  /// Injectable for tests; defaults to the real API client.
  final ApiClient apiClient;

  List<Short> _shorts = [];
  List<Short> get shorts => _shorts;

  bool _isLoading = true;
  bool get isLoading => _isLoading;

  bool _disposed = false;

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  void _safeNotify() {
    if (!_disposed) notifyListeners();
  }

  Set<String> _subscribedChannelIds = const {};
  Set<String>? _candidateChannelIds;
  Set<String>? _selectedChannelIds;
  Set<String>? _selectedGroupIds;

  CommunityShortsController({
    ApiClient? apiClient,
    Set<String> subscribedChannelIds = const {},
  })  : apiClient = apiClient ?? ApiClient(),
        _subscribedChannelIds = Set<String>.of(subscribedChannelIds) {
    _candidateChannelIds = resolveSubscribedChannelIds(
      subscribedChannelIds: _subscribedChannelIds,
    );
    _loadCachedShorts();
  }

  /// Active channel filter: `null` means show every short.
  Set<String>? get _effectiveChannelIds {
    if (_subscribedChannelIds.isEmpty) return null;
    final ids = _candidateChannelIds;
    if (ids == null || ids.isEmpty) return null;
    return ids;
  }

  /// Explicit channel selection from the Shorts grid. `null` means use the
  /// normal feed (all followed channels when subscribed, all otherwise).
  Set<String>? get _activeChannelIds =>
      _selectedChannelIds ?? _effectiveChannelIds;

  Set<String> get selectedChannelIds =>
      Set<String>.unmodifiable(_selectedChannelIds ?? const {});

  Set<String> get selectedGroupIds =>
      Set<String>.unmodifiable(_selectedGroupIds ?? const {});

  /// Cache key scoped to the active filter so a user with no subscriptions
  /// never sees a stale subscriptions-filtered snapshot, and vice versa.
  /// Exposed for test assertions.
  String get activeCacheKey {
    if (_curatedOnly) return '${_cacheKeyAll}_curated';
    final ids = _activeChannelIds;
    final groups = _selectedGroupIds;
    if (ids == null && (groups == null || groups.isEmpty)) return _cacheKeyAll;
    final channelPart = ids == null ? '' : _stableHash(_joinedSortedIds(ids));
    final groupPart =
        (groups == null || groups.isEmpty) ? '' : '_g_${_stableHash(_joinedSortedIds(groups))}';
    return '${_cacheKeyAll}_sub_$channelPart$groupPart';
  }

  static String _joinedSortedIds(Set<String> ids) {
    final list = ids.toList()..sort();
    return list.join(',');
  }

  static bool _filtersEqual(Set<String>? a, Set<String>? b) {
    if (a == null || b == null) return a == b;
    if (a.length != b.length) return false;
    return a.containsAll(b);
  }

  /// Stable length-bounded hash (31-bit) so the filter-scoped cache key is
  /// identical across runs and platforms. All arithmetic stays well within the
  /// 53-bit safe-integer range even on web, so the result never varies.
  static String _stableHash(String input) {
    var hash = 0;
    for (final unit in input.codeUnits) {
      hash = ((hash * 0x10CD5) + unit) & 0x7FFFFFFF;
    }
    return hash.toRadixString(16).padLeft(8, '0');
  }

  /// Recomputes the subscriptions filter from the current subscription state.
  /// Refetches (and resets the feed) only when the resolved candidate set
  /// actually changed.
  Future<void> updateSubscriptionContext({
    required Set<String> subscribedChannelIds,
  }) async {
    final previous = _activeChannelIds;
    _subscribedChannelIds = Set<String>.of(subscribedChannelIds);
    _candidateChannelIds = resolveSubscribedChannelIds(
      subscribedChannelIds: _subscribedChannelIds,
    );

    if (_selectedChannelIds != null) {
      final eligibleIds = _candidateChannelIds ?? const <String>{};
      final retained = _selectedChannelIds!.intersection(eligibleIds);
      _selectedChannelIds = retained.isEmpty ? null : retained;
    }

    if (_filtersEqual(previous, _activeChannelIds)) {
      _safeNotify();
      return;
    }

    // Filter mode changed: reset pagination, swap to the matching cache, and
    // refetch from the network.
    _page = 1;
    _hasMore = true;
    _shorts = [];
    _isLoading = true;
    await _loadCachedShorts();
    _safeNotify();
    return fetchShorts();
  }

  /// Loads the last-fetched shorts from disk immediately so the feed can
  /// render without waiting on the network. A background refresh then updates
  /// it in place (stale-while-revalidate).
  Future<void> _loadCachedShorts() async {
    final cacheKey = activeCacheKey;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (cacheKey != activeCacheKey) return;
      final cachedJson = prefs.getString(cacheKey);
      if (cachedJson == null || cachedJson.isEmpty) return;
      final List<dynamic> list = jsonDecode(cachedJson);
      final cached = list
          .whereType<Map<String, dynamic>>()
          .map((j) => Short.fromJson(j))
          .toList();
      if (cached.isEmpty) return;
      _shorts = cached;
      _isLoading = false;
      _safeNotify();
    } catch (_) {
      // Corrupt/old cache is non-fatal; fall through to the network.
    }
  }

  Future<void> _saveCachedShorts(List<Short> shorts, String cacheKey) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        cacheKey,
        jsonEncode(shorts.take(50).map((s) => s.toJson()).toList()),
      );
    } catch (_) {}
  }

  bool _isLoadingMore = false;
  bool get isLoadingMore => _isLoadingMore;

  int _page = 1;
  bool _hasMore = true;
  bool get hasMore => _hasMore;

  bool _favouriteOnly = false;
  bool get favouriteOnly => _favouriteOnly;

  bool _curatedOnly = false;
  bool get curatedOnly => _curatedOnly;

  String _watchStatusFilter = 'all';
  String get watchStatusFilter => _watchStatusFilter;

  List<Short> get displayShorts {
    final byId = <String, Short>{for (final short in _shorts) short.id: short};
    if (_favouriteOnly) {
      for (final item in UserSyncService.instance
          .favouriteItems(UserSyncService.favouriteShortType)) {
        if (item['id'] is String && item['title'] is String && (item['title'] as String).isNotEmpty) {
          byId.putIfAbsent(item['id'] as String, () => Short.fromJson(item));
        }
      }
    }
    return byId.values.toList(growable: false);
  }

  List<Short> get filteredShorts {
    final favouriteIds = UserSyncService.instance
        .favouriteIds(UserSyncService.favouriteShortType);
    final selectedIds = _selectedChannelIds;
    final selectedGroups = _selectedGroupIds;
    final userService = UserService();
    return displayShorts.where((short) {
      if (_favouriteOnly && !favouriteIds.contains(short.id)) return false;
      if (_curatedOnly && short.channelId.isNotEmpty) return false;
      final hasChannels = selectedIds != null && selectedIds.isNotEmpty;
      final hasGroups = selectedGroups != null && selectedGroups.isNotEmpty;
      if (hasChannels || hasGroups) {
        final matchChannel = hasChannels && selectedIds.contains(short.channelId);
        final matchGroup =
            hasGroups && short.groupId != null && selectedGroups.contains(short.groupId);
        if (!matchChannel && !matchGroup) return false;
      }
      final dur = short.durationSeconds > 0 ? short.durationSeconds : null;
      switch (_watchStatusFilter) {
        case 'watched':
          return userService.isWatched(short.id,
              duration: short.duration, durationSeconds: dur);
        case 'unwatched':
          return !userService.isWatched(short.id,
              duration: short.duration, durationSeconds: dur);
        case 'in_progress':
          return userService.progressFraction(short.id,
                      duration: short.duration, durationSeconds: dur) >
                  0 &&
              !userService.isWatched(short.id,
                  duration: short.duration, durationSeconds: dur);
        default:
          return true;
      }
    }).toList();
  }

  void setWatchStatusFilter(String filter) {
    final next = (_watchStatusFilter == filter) ? 'all' : filter;
    if (_watchStatusFilter == next) return;
    _watchStatusFilter = next;
    _safeNotify();
  }

  /// Sets [filter] directly without toggle-off behavior (used on sheet Apply).
  void setWatchStatus(String filter) {
    if (_watchStatusFilter == filter) return;
    _watchStatusFilter = filter;
    _safeNotify();
  }

  /// Clears channel, group, favourite, and watch-status filters together.
  Future<void> resetFilters() async {
    final hadChannels =
        _selectedChannelIds != null && _selectedChannelIds!.isNotEmpty;
    final hadGroups =
        _selectedGroupIds != null && _selectedGroupIds!.isNotEmpty;
    final hadCurated = _curatedOnly;
    final hadLocal = _favouriteOnly || _watchStatusFilter != 'all';
    _favouriteOnly = false;
    _curatedOnly = false;
    _watchStatusFilter = 'all';
    if (hadChannels || hadGroups || hadCurated) {
      await setSourceFilters(channelIds: const {}, groupIds: const {});
      return;
    }
    if (hadLocal) {
      _safeNotify();
    }
  }

  void setFavouriteOnly(bool favouriteOnly) {
    if (_favouriteOnly == favouriteOnly) return;
    _favouriteOnly = favouriteOnly;
    _safeNotify();
  }

  Future<void> setCuratedOnly(bool curatedOnly) async {
    if (_curatedOnly == curatedOnly) return;
    _curatedOnly = curatedOnly;
    if (curatedOnly) {
      _selectedChannelIds = null;
    }
    _page = 1;
    _hasMore = true;
    _shorts = [];
    _isLoading = true;
    await _loadCachedShorts();
    _safeNotify();
    await fetchShorts();
  }

  /// Applies an OR-based channel filter. An empty selection clears the filter.
  Future<void> setChannelFilter(Set<String> channelIds) =>
      setSourceFilters(channelIds: channelIds, groupIds: _selectedGroupIds ?? const {});

  Future<void> setGroupFilter(Set<String> groupIds) =>
      setSourceFilters(channelIds: _selectedChannelIds ?? const {}, groupIds: groupIds);

  Future<void> setSourceFilters({
    required Set<String> channelIds,
    required Set<String> groupIds,
  }) async {
    final nextChannels = channelIds.isEmpty ? null : Set<String>.of(channelIds);
    final nextGroups = groupIds.isEmpty ? null : Set<String>.of(groupIds);
    if (nextChannels != null && nextChannels.isNotEmpty) {
      _curatedOnly = false;
    }
    if (_filtersEqual(_selectedChannelIds, nextChannels) &&
        _filtersEqual(_selectedGroupIds, nextGroups) &&
        _shorts.isNotEmpty) {
      return;
    }
    _selectedChannelIds = nextChannels;
    _selectedGroupIds = nextGroups;
    _page = 1;
    _hasMore = true;
    _shorts = [];
    _isLoading = true;
    await _loadCachedShorts();
    _safeNotify();
    await fetchShorts();
  }

  Future<void> fetchShorts() async {
    final cacheKeySnapshot = activeCacheKey;
    final curatedSnapshot = _curatedOnly;
    final explicitChannels = _selectedChannelIds;
    final explicitGroups = _selectedGroupIds;
    final filterSnapshot = _activeChannelIds == null
        ? null
        : Set<String>.of(_activeChannelIds!);
    final groupSnapshot = explicitGroups == null ? null : Set<String>.of(explicitGroups);
    final includeGroups = !curatedSnapshot &&
        (explicitChannels == null || explicitChannels.isEmpty) &&
        (groupSnapshot == null || groupSnapshot.isEmpty);
    _page = 1;
    _hasMore = true;
    // Only block the whole feed on the network when we have nothing to show yet.
    _isLoading = _shorts.isEmpty;
    _safeNotify();

    try {
      final response = await apiClient.dio.get(
        '/videos',
        queryParameters: {
          'type': 'SHORT',
          'limit': 30,
          'offset': 0,
          if (curatedSnapshot) 'curatedOnly': 'true',
          if (!curatedSnapshot &&
              filterSnapshot != null &&
              (groupSnapshot == null ||
                  groupSnapshot.isEmpty ||
                  (explicitChannels != null && explicitChannels.isNotEmpty)))
            'channelIds': filterSnapshot.join(','),
          if (groupSnapshot != null && groupSnapshot.isNotEmpty)
            'groupIds': groupSnapshot.join(','),
          if (includeGroups) 'includeGroups': 'true',
        },
      );
      if (response.statusCode == 200 && response.data != null) {
        // Ignore a response that resolved under a now-stale filter mode.
        if (curatedSnapshot != _curatedOnly ||
            !_filtersEqual(filterSnapshot, _activeChannelIds) ||
            !_filtersEqual(groupSnapshot, _selectedGroupIds)) {
          return;
        }
        final dynamic raw = response.data;
        final List<dynamic> list =
            raw is List ? raw : (raw['videos'] ?? raw['data'] ?? []);

        final allVideos = list
            .whereType<Map<String, dynamic>>()
            .map((v) => Short.fromJson(v))
            .toList();

        if (allVideos.isNotEmpty) {
          final shortsOnly = allVideos
              .where((s) => s.type?.toUpperCase() == 'SHORT')
              .toList();

          _shorts = shortsOnly;
          _isLoading = false;
          _safeNotify();
          await _saveCachedShorts(shortsOnly, cacheKeySnapshot);
          return;
        }
      }

      _shorts = [];
      _isLoading = false;
      _safeNotify();
    } catch (e) {
      debugPrint('Error fetching shorts: $e');
      if (_filtersEqual(filterSnapshot, _activeChannelIds)) {
        _shorts = [];
        _isLoading = false;
        _safeNotify();
      }
    }
  }

  Future<void> loadMoreShorts() async {
    if (_isLoadingMore || !_hasMore) return;

    final curatedSnapshot = _curatedOnly;
    final explicitChannels = _selectedChannelIds;
    final groupSnapshot =
        _selectedGroupIds == null ? null : Set<String>.of(_selectedGroupIds!);
    final filterSnapshot = _activeChannelIds == null
        ? null
        : Set<String>.of(_activeChannelIds!);
    final includeGroups = !curatedSnapshot &&
        (explicitChannels == null || explicitChannels.isEmpty) &&
        (groupSnapshot == null || groupSnapshot.isEmpty);
    _isLoadingMore = true;
    _safeNotify();

    try {
      final nextPage = _page + 1;
      final offset = (nextPage - 1) * 30;
      final response = await apiClient.dio.get(
        '/videos',
        queryParameters: {
          'type': 'SHORT',
          'limit': 30,
          'offset': offset,
          if (curatedSnapshot) 'curatedOnly': 'true',
          if (!curatedSnapshot &&
              filterSnapshot != null &&
              (groupSnapshot == null ||
                  groupSnapshot.isEmpty ||
                  (explicitChannels != null && explicitChannels.isNotEmpty)))
            'channelIds': filterSnapshot.join(','),
          if (groupSnapshot != null && groupSnapshot.isNotEmpty)
            'groupIds': groupSnapshot.join(','),
          if (includeGroups) 'includeGroups': 'true',
        },
      );
      if (response.statusCode == 200 && response.data != null) {
        if (curatedSnapshot != _curatedOnly ||
            !_filtersEqual(filterSnapshot, _activeChannelIds) ||
            !_filtersEqual(groupSnapshot, _selectedGroupIds)) {
          return;
        }
        final dynamic raw = response.data;
        final List<dynamic> list =
            raw is List ? raw : (raw['videos'] ?? raw['data'] ?? []);

        final newVideos = list
            .whereType<Map<String, dynamic>>()
            .map((v) => Short.fromJson(v))
            .where((s) => s.type?.toUpperCase() == 'SHORT')
            .toList();

        if (newVideos.isEmpty) {
          _hasMore = false;
        } else {
          _page = nextPage;
          final existingIds = _shorts.map((s) => s.id).toSet();
          final uniqueNew = newVideos.where((s) => !existingIds.contains(s.id)).toList();
          _shorts.addAll(uniqueNew);
        }
      }
    } catch (e) {
      debugPrint('Load more shorts error: $e');
    } finally {
      _isLoadingMore = false;
      _safeNotify();
    }
  }

  void insertShortAtBeginning(Short short) {
    _shorts.insert(0, short);
    _safeNotify();
  }
}
