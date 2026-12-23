import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/api/api_client.dart';
import '../../core/models/channel.dart';
import '../../core/models/channel_request.dart';
import '../auth/auth_service.dart';
import '../notifications/services/channel_revocations.dart';
import '../../core/services/user_sync_service.dart';

class ChannelService extends ChangeNotifier {
  static final ChannelService _instance = ChannelService._internal();
  factory ChannelService() => _instance;

  AuthService? _authService;
  AuthService? get authService => _authService;

  late final Dio _dio;
  late final UserSyncService _syncService;

  ChannelService._internal({Dio? dio, UserSyncService? syncService})
      : _dio = dio ?? ApiClient().dio,
        _syncService = syncService ?? UserSyncService.instance {
    ChannelRevocations.instance.addListener(_invalidateChannel);
    _loadFromPrefs();
    _syncService.addListener(_onSyncStateChanged);
  }

  void _onSyncStateChanged() {
    if (_syncService.activeUserId == null) {
      if (_subscribedIds.isNotEmpty) {
        _subscribedIds.clear();
        _syncSubscriptionStatus();
        notifyListeners();
      }
      return;
    }
    final remote = _syncService.remoteState;
    final subs = remote?['subscriptions'];
    if (subs is! List) return;
    final serverIds = subs.whereType<String>().toSet();
    final projected = _projectWithPendingOps(serverIds);
    if (!setEquals(projected, _subscribedIds)) {
      _subscribedIds = projected;
      _saveToPrefs();
      _syncSubscriptionStatus();
      notifyListeners();
    }
  }

  Set<String> _projectWithPendingOps(Set<String> serverIds) {
    final result = Set<String>.from(serverIds);
    for (final op in _syncService.pendingOps.values) {
      if (op.kind != 'subscription') continue;
      if (op.isActive == true) {
        result.add(op.itemId);
      } else {
        result.remove(op.itemId);
      }
    }
    return result;
  }

  @visibleForTesting
  ChannelService.forTesting({
    Dio? dio,
    AuthService? authService,
    UserSyncService? syncService,
  })  : _dio = dio ?? ApiClient().dio,
        _syncService = syncService ?? UserSyncService.instance {
    attachToAuth(authService);
    _syncService.addListener(_onSyncStateChanged);
  }

  @override
  void dispose() {
    ChannelRevocations.instance.removeListener(_invalidateChannel);
    _authService?.removeListener(_onAuthChanged);
    _syncService.removeListener(_onSyncStateChanged);
    super.dispose();
  }

  @visibleForTesting
  void setChannelsForTesting(List<Channel> channels) {
    _channels = channels;
    for (final ch in channels) {
      _rememberChannelName(ch.id, ch.name);
    }
    _syncSubscriptionStatus();
    notifyListeners();
  }

  void attachToAuth(AuthService? authService) {
    if (identical(_authService, authService)) return;
    _authService?.removeListener(_onAuthChanged);
    _authService = authService;
    authService?.addListener(_onAuthChanged);
    _onAuthChanged();
  }

  void _onAuthChanged() {
    final user = _authService?.currentUser?.id;
    if (!_isAuthenticated || user == null) {
      _subscriptionsAttemptedUser = null;
      _subscriptionMutationVersion++;
      return;
    }
    if (_authService?.canSync == true) unawaited(loadSubscriptions());
  }

  bool get _isAuthenticated => _authService?.isAuthenticated ?? false;
  bool get _isAdmin => _authService?.isAdmin ?? false;
  List<Channel> _channels = [];
  List<Map<String, dynamic>> _channelRequests = [];
  bool _isLoading = false;
  bool _isLoadingRequests = false;
  String? _lastRequestError;
  String? _lastSearchError;
  Set<String> _subscribedIds = {};
  final Map<String, String> _channelNamesById = {};
  int _subscriptionMutationVersion = 0;
  String? _subscriptionsAttemptedUser;
  String? _subscriptionsInFlightUser;
  Future<void>? _inFlightSubscriptionsSync;
  Future<void>? _inFlightChannels;
  DateTime? _channelsFetchedAt;
  static const _channelsCacheDuration = Duration(minutes: 10);

  List<Channel> get channels => _channels;
  List<Channel> get shortsChannels =>
      _channels.where((c) => c.hasShorts).toList();
  List<Map<String, dynamic>> get channelRequests => _channelRequests;
  bool get isLoading => _isLoading;
  bool get isLoadingRequests => _isLoadingRequests;
  String? get lastRequestError => _lastRequestError;
  String? get lastSearchError => _lastSearchError;
  Set<String> get subscribedChannelIds => _subscribedIds;
  Set<String> get followedChannelIds => _subscribedIds;

  bool isSubscribed(String channelId) => _subscribedIds.contains(channelId);
  bool isFollowing(String channelId) => isSubscribed(channelId);
  bool isFollowed(String channelId) => isFollowing(channelId);

  /// Names of the currently subscribed/followed channels (trimmed). Other features
  /// (audio YouTube tab) bridge channel subscriptions to their own data by
  /// name, so names are remembered whenever they are learned — from the
  /// backend subscription payload, the channel list, or persisted prefs.
  Set<String> get subscribedChannelNames {
    final names = <String>{};
    for (final id in _subscribedIds) {
      final name = _channelNamesById[id];
      if (name != null && name.isNotEmpty) names.add(name);
    }
    return names;
  }
  Set<String> get followedChannelNames => subscribedChannelNames;

  void toggleFollow(String channelId) => toggleSubscribe(channelId);
  Future<void> loadFollowing() => loadSubscriptions();

  /// Seeds initial followed channel IDs (e.g. from onboarding).
  void seedSubscribedIds(Set<String> ids) {
    if (ids.isEmpty) return;
    _subscriptionMutationVersion++;
    final newIds = ids.difference(_subscribedIds);
    final merged = {..._subscribedIds, ...ids};
    if (merged.length != _subscribedIds.length) {
      _subscribedIds = merged;
      _syncSubscriptionStatus();
      _saveToPrefs();
      notifyListeners();
    }
    if (_isAuthenticated && _syncService.activeUserId != null) {
      unawaited(_syncService.enqueueSubscriptions({
        for (final id in newIds) id: true,
      }));
    }
  }

  void _rememberChannelName(String? id, String? name) {
    if (id == null || id.isEmpty) return;
    final clean = (name ?? '').trim();
    if (clean.isEmpty) return;
    _channelNamesById[id] = clean;
  }

  /// Explicit refresh bypasses the session snapshot.
  Future<void> refreshSubscriptions() {
    _subscriptionsAttemptedUser = null;
    return loadSubscriptions();
  }

  /// The account is loaded once on sign-in or startup. Screens reuse the
  /// snapshot, including after local follow changes.
  Future<void> loadSubscriptions() async {
    if (_isAuthenticated && _authService?.canSync != true) return;
    final user = _authService?.currentUser?.id;
    final pending = _inFlightSubscriptionsSync;
    if (pending != null && _subscriptionsInFlightUser == user) return pending;
    if (_isAuthenticated && user != null && _subscriptionsAttemptedUser == user) {
      return;
    }
    if (_isAuthenticated) _subscriptionsAttemptedUser = user;
    final future = _performLoadSubscriptions();
    _inFlightSubscriptionsSync = future;
    _subscriptionsInFlightUser = user;
    try {
      await future;
    } finally {
      if (identical(_inFlightSubscriptionsSync, future)) {
        _inFlightSubscriptionsSync = null;
        _subscriptionsInFlightUser = null;
        if (user != null && _isAuthenticated &&
            user == _authService?.currentUser?.id && _subscriptionsAttemptedUser == null) {
          unawaited(loadSubscriptions());
        }
      }
    }
  }

  Future<void> _performLoadSubscriptions() async {
    if (_isAuthenticated) {
      final user = _authService?.currentUser?.id;
      if (_subscribedIds.isEmpty) {
        await _loadFromPrefs();
      }
      if (!_isAuthenticated || user != _authService?.currentUser?.id) return;
      await _loadFromBackend();
    } else {
      await _loadFromPrefs();
    }
    notifyListeners();
  }

  Future<void> _loadFromBackend() async {
    final versionBefore = _subscriptionMutationVersion;
    final acknowledgementVersion = _syncService.acknowledgementVersion;
    final userId = _authService?.currentUser?.id;
    try {
      final response = await _with404Fallback(
        (prefix) => _dio.get('$prefix/channels/subscriptions'),
      );

      if (versionBefore != _subscriptionMutationVersion ||
          acknowledgementVersion != _syncService.acknowledgementVersion ||
          userId != _authService?.currentUser?.id) {
        if (userId == _authService?.currentUser?.id) {
          _subscriptionsAttemptedUser = null;
        }
        return;
      }

      if (response.statusCode == 200 && response.data != null) {
        final channelIds = (response.data['channelIds'] as List?)
                ?.whereType<String>()
                .toSet() ??
            const <String>{};
        _subscribedIds = _projectWithPendingOps(channelIds);

        final subscribedChannels = response.data['channels'];
        if (subscribedChannels is List) {
          for (final entry in subscribedChannels.whereType<Map>()) {
            final id = entry['id'];
            if (id is String && _subscribedIds.contains(id)) {
              _rememberChannelName(id, entry['name'] as String?);
            }
          }
        }

        await _saveToPrefs();
        _syncSubscriptionStatus();
      }
    } catch (e) {
      debugPrint('Error loading subscriptions from backend: $e');
      if (versionBefore == _subscriptionMutationVersion &&
          acknowledgementVersion == _syncService.acknowledgementVersion &&
          userId == _authService?.currentUser?.id) {
        await _loadFromPrefs();
      }
    }
  }

  Future<void> _loadFromPrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final list = prefs.getStringList('subscribed_channel_ids') ?? [];
      _subscribedIds = list.toSet();

      final namesJson = prefs.getString('subscribed_channel_names');
      if (namesJson != null && namesJson.isNotEmpty) {
        final decoded = jsonDecode(namesJson);
        if (decoded is Map) {
          for (final entry in decoded.entries) {
            if (entry.key is String) {
              _rememberChannelName(entry.key as String, entry.value as String?);
            }
          }
        }
      }
      _syncSubscriptionStatus();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> _saveToPrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList('subscribed_channel_ids', _subscribedIds.toList());

      // Persist names only for the currently subscribed ids so the map does
      // not retain stale entries across accounts or sign-outs.
      final subscribedNamesJson = jsonEncode({
        for (final id in _subscribedIds)
          if (_channelNamesById[id] != null) id: _channelNamesById[id],
      });
      await prefs.setString('subscribed_channel_names', subscribedNamesJson);
    } catch (_) {}
  }

  void _syncSubscriptionStatus() {
    for (int i = 0; i < _channels.length; i++) {
      final ch = _channels[i];
      if (_subscribedIds.contains(ch.id) != ch.isSubscribed) {
        _channels[i] = ch.copyWith(isSubscribed: _subscribedIds.contains(ch.id));
      }
    }
  }

  void _invalidateChannel() {
    _channelsFetchedAt = null;
    final id = ChannelRevocations.instance.lastChannelId;
    if (id == null) return;
    _channels = _channels.where((channel) => channel.id != id).toList();
    notifyListeners();
  }

  Future<void> fetchChannels() => _fetchChannels();

  Future<void> refreshChannels() => _fetchChannels(force: true);

  Future<void> _fetchChannels({bool force = false}) async {
    final pending = _inFlightChannels;
    if (pending != null) {
      await pending;
      if (!force) return;
    }
    final fetchedAt = _channelsFetchedAt;
    if (!force && fetchedAt != null &&
        DateTime.now().difference(fetchedAt) < _channelsCacheDuration) return;
    final request = _loadPublicChannels();
    _inFlightChannels = request;
    try {
      await request;
    } finally {
      if (identical(_inFlightChannels, request)) _inFlightChannels = null;
    }
  }

  Future<void> _loadPublicChannels() async {
    final revision = ChannelRevocations.instance.revision;
    _isLoading = true;
    notifyListeners();

    try {
      final response = await _with404Fallback(
        (prefix) => _dio.get('$prefix/channels'),
      );

      if (revision != ChannelRevocations.instance.revision) return;
      if (response.statusCode == 200 && response.data != null) {
        final dynamic raw = response.data;
        final List<dynamic> list = raw is List ? raw : (raw['channels'] ?? raw['data'] ?? []);
        _channels = list
            .whereType<Map>()
            .map((c) => Channel.fromJson(Map<String, dynamic>.from(c)))
            .toList();

        for (final ch in _channels) {
          _rememberChannelName(ch.id, ch.name);
        }

        _syncSubscriptionStatus();
        _channelsFetchedAt = DateTime.now();
      }
    } catch (e) {
      debugPrint('Error fetching channels: $e');
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<Response<dynamic>> _with404Fallback(
    Future<Response<dynamic>> Function(String prefix) call,
  ) async {
    try {
      return await call('/api');
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) {
        return await call('');
      }
      rethrow;
    }
  }

  String _extractDioError(Object e, String fallback) {
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map) {
        final msg = data['message'];
        if (msg is String && msg.trim().isNotEmpty) return msg.trim();
        if (msg is List && msg.isNotEmpty) return msg.first.toString();
      } else if (data is String && data.trim().isNotEmpty) {
        return data.trim();
      }
    }
    return fallback;
  }

  Future<void> fetchRequests() async {
    if (_authService != null && !_isAdmin) {
      if (_channelRequests.isNotEmpty) {
        _channelRequests = [];
        notifyListeners();
      }
      return;
    }
    _isLoadingRequests = true;
    notifyListeners();

    try {
      final response = await _with404Fallback(
        (prefix) => _dio.get('$prefix/channels/requests'),
      );
      if (response.statusCode == 200 && response.data != null) {
        final List<dynamic> list = response.data is List ? response.data : [];
        _channelRequests = list.whereType<Map<String, dynamic>>().toList();
      }
    } catch (e) {
      debugPrint('Error fetching channel requests: $e');
    } finally {
      _isLoadingRequests = false;
      notifyListeners();
    }
  }

  Future<Channel?> fetchChannelDetails(String channelId) async {
    try {
      dynamic response;
      try {
        response = await _dio.get('/api/channels/$channelId');
      } catch (_) {
        response = await _dio.get('/channels/$channelId');
      }

      if (response.statusCode == 200 && response.data != null) {
        final ch = Channel.fromJson(response.data);
        _rememberChannelName(ch.id, ch.name);
        return ch.copyWith(isSubscribed: _subscribedIds.contains(ch.id));
      }
    } catch (e) {
      debugPrint('Error fetching channel details for $channelId: $e');
    }
    return null;
  }

  Future<List<Map<String, dynamic>>> searchYouTubeChannels(String query) async {
    final trimmed = query.trim();
    _lastSearchError = null;
    if (trimmed.length < 2) return [];

    try {
      final response = await _with404Fallback(
        (prefix) => _dio.get(
          '$prefix/channels/search-youtube',
          queryParameters: {'q': trimmed},
        ),
      );

      if (response.statusCode == 200 && response.data != null) {
        final dynamic list = response.data is List ? response.data : [];
        return list.whereType<Map<String, dynamic>>().toList();
      }
    } catch (e) {
      debugPrint('Error searching YouTube channels: $e');
      _lastSearchError = _extractDioError(
        e,
        'Could not search YouTube right now. Try pasting the channel URL directly.',
      );
    }
    return [];
  }

  Future<bool> addChannel({
    required String channelUrl,
    String? name,
    String? category,
    String? language,
    String? adminEmail,
  }) async {
    _lastRequestError = null;
    try {
      final data = {
        'channelUrl': channelUrl,
        'name': name,
        'category': category,
        'language': language,
        'adminEmail': adminEmail,
      };

      dynamic response;
      try {
        response = await _dio.post('/api/channels', data: data);
      } catch (_) {
        response = await _dio.post('/channels', data: data);
      }

      if (response.statusCode == 200 || response.statusCode == 201) {
        if (_isAdmin) {
          await fetchAdminChannels();
        } else {
          await refreshChannels();
        }
        return true;
      }
    } catch (e) {
      debugPrint('Error adding channel: $e');
      _lastRequestError = _extractDioError(e, 'Failed to add channel');
    }
    return false;
  }

  Future<bool> toggleChannelActive(Channel ch) async {
    final action = ch.isActive ? 'suspend' : 'activate';
    try {
      final response = await _with404Fallback(
        (prefix) => _dio.post('$prefix/channels/${ch.id}/$action'),
      );
      if (response.statusCode == 200 || response.statusCode == 201) {
        final idx = _channels.indexWhere((c) => c.id == ch.id);
        if (idx != -1) {
          _channels[idx] = _channels[idx].copyWith(isActive: !ch.isActive);
          notifyListeners();
        }
        return true;
      }
    } catch (e) {
      debugPrint('Error toggling channel active status: $e');
    }
    return false;
  }

  Future<void> fetchAdminChannels() async {
    _channelsFetchedAt = null;
    _isLoading = true;
    notifyListeners();
    try {
      dynamic response;
      try {
        response = await _dio.get('/api/channels/admin/all');
      } catch (_) {
        response = await _dio.get('/channels/admin/all');
      }
      if (response.statusCode == 200 && response.data is List) {
        _channels = (response.data as List)
            .whereType<Map<String, dynamic>>()
            .map((j) {
              final ch = Channel.fromJson(j);
              _rememberChannelName(ch.id, ch.name);
              return ch.copyWith(isSubscribed: _subscribedIds.contains(ch.id));
            })
            .toList();
      }
    } catch (e) {
      debugPrint('Error fetching admin channels: $e');
      await refreshChannels();
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<bool> removeChannel(String channelId) async {
    try {
      final response = await _with404Fallback(
        (prefix) => _dio.delete('$prefix/channels/$channelId'),
      );
      if (response.statusCode == 200 || response.statusCode == 204) {
        _channels.removeWhere((c) => c.id == channelId);
        _subscribedIds.remove(channelId);
        _channelNamesById.remove(channelId);
        await _saveToPrefs();
        notifyListeners();
        return true;
      }
    } catch (e) {
      debugPrint('Error removing channel: $e');
    }
    return false;
  }

  Future<bool> submitChannelRequest(ChannelRequest request) async {
    _lastRequestError = null;
    try {
      final response = await _with404Fallback(
        (prefix) => _dio.post(
          '$prefix/channels/request',
          data: request.toJson(),
        ),
      );
      if (response.statusCode == 200 || response.statusCode == 201) {
        if (_isAdmin) {
          await fetchRequests();
        }
        return true;
      }
    } catch (e) {
      debugPrint('Error submitting channel request: $e');
      _lastRequestError = _extractDioError(e, 'Failed to submit request');
    }
    return false;
  }

  Future<bool> approveRequest(String requestId, [String? adminEmail]) async {
    _lastRequestError = null;
    try {
      final response = await _with404Fallback(
        (prefix) => _dio.post(
          '$prefix/channels/requests/$requestId/approve',
          data: {'adminEmail': adminEmail},
        ),
      );
      if (response.statusCode == 200 || response.statusCode == 201) {
        await fetchAdminChannels();
        await fetchRequests();
        return true;
      }
    } catch (e) {
      debugPrint('Error approving channel request: $e');
      _lastRequestError = _extractDioError(e, 'Approval failed');
    }
    return false;
  }

  Future<bool> rejectRequest(String requestId, [String? reason]) async {
    _lastRequestError = null;
    try {
      final response = await _with404Fallback(
        (prefix) => _dio.post(
          '$prefix/channels/requests/$requestId/reject',
          data: {'reason': reason},
        ),
      );
      if (response.statusCode == 200 || response.statusCode == 201) {
        await fetchRequests();
        return true;
      }
    } catch (e) {
      debugPrint('Error rejecting channel request: $e');
      _lastRequestError = _extractDioError(e, 'Rejection failed');
    }
    return false;
  }

  void toggleSubscribe(String channelId) {
    _subscriptionMutationVersion++;
    final wasSubscribed = _subscribedIds.contains(channelId);
    final willSubscribe = !wasSubscribed;

    _applySubscriptionState(channelId, willSubscribe);
    _saveToPrefs();
    notifyListeners();

    unawaited(_persistFollowChange(
      channelId,
      willSubscribe,
      wasSubscribed,
    ));
  }

  Future<void> _persistFollowChange(
    String channelId,
    bool followed,
    bool wasFollowed,
  ) async {
    if (!_isAuthenticated) return;
    if (_syncService.activeUserId != null &&
        (_authService?.currentUser == null ||
            _authService!.currentUser!.id == _syncService.activeUserId)) {
      await _syncService.enqueueSubscription(channelId, followed);
    } else {
      try {
        if (followed) {
          await _dio.post('/api/channels/$channelId/subscribe');
        } else {
          await _dio.delete('/api/channels/$channelId/subscribe');
        }
      } catch (error) {
        debugPrint('Subscription backend sync failed, reverting: $error');
        _applySubscriptionState(channelId, wasFollowed);
        await _saveToPrefs();
        notifyListeners();
      }
    }
  }

  /// Applies the difference between two explicit sets of channel selections.
  Future<void> saveChannelSelections(
    Set<String> previous,
    Set<String> selected,
  ) async {
    final changes = {
      for (final id in previous.difference(selected)) id: false,
      for (final id in selected.difference(previous)) id: true,
    };
    if (changes.isEmpty) return;
    _subscriptionMutationVersion++;
    for (final change in changes.entries) {
      _applySubscriptionState(change.key, change.value);
    }
    notifyListeners();
    await _saveToPrefs();
    if (_syncService.activeUserId != null &&
        (_authService?.currentUser == null ||
            _authService!.currentUser!.id == _syncService.activeUserId)) {
      await _syncService.enqueueSubscriptions(changes);
    }
  }

  void _applySubscriptionState(String channelId, bool subscribed) {
    if (subscribed) {
      _subscribedIds.add(channelId);
    } else {
      _subscribedIds.remove(channelId);
    }

    final index = _channels.indexWhere((c) => c.id == channelId);
    if (index != -1) {
      final ch = _channels[index];
      _channels[index] = ch.copyWith(isSubscribed: subscribed);
    }
  }
}
