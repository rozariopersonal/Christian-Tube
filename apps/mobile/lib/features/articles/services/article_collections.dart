import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/api/api_client.dart';
import '../../auth/auth_service.dart';

/// Account scoped article state with a durable outbox.
class ArticleCollections extends ChangeNotifier {
  static ArticleCollections? _activeInstance;
  static final instance = ArticleCollections._();
  static void onResume() {
    final active = _activeInstance;
    if (active != null) unawaited(active.sync(refresh: true));
  }
  static void onBackground() {
    final active = _activeInstance;
    if (active != null) unawaited(active.sync());
  }
  ArticleCollections._() {
    _activeInstance = this;
    AuthService.shared?.addListener(_onAuthChanged);
    _ready = _switchUser();
  }
  @visibleForTesting
  ArticleCollections.forTesting(
      {required String? Function() userId, required Dio dio})
      : _testUserId = userId,
        _testDio = dio {
    _ready = _switchUser();
  }
  String? Function()? _testUserId;
  Dio? _testDio;
  bool get _canSync => _testUserId != null
      ? _testUserId!() != null
      : (AuthService.shared?.canSync ?? false);
  @override
  void dispose() {
    _retry?.cancel();
    _scheduledSync?.cancel();
    if (_testUserId == null) AuthService.shared?.removeListener(_onAuthChanged);
    super.dispose();
  }

  late Future<void> _ready;
  Future<void> get ready => _ready;
  void _onAuthChanged() {
    _ready = _switchUser();
  }

  final Map<String, Map<String, dynamic>> _states = {};
  List<Map<String, dynamic>> _pending = [];
  List<Map<String, dynamic>> _duringLoad = [];
  String? _user;
  bool _initialized = false;
  int _generation = 0;
  bool _syncing = false;
  bool _loading = false;
  bool _remoteLoaded = false;
  Map<String, dynamic> _guest = {};
  bool get hasGuestCollections =>
      _user != null && _remoteLoaded && _guest.isNotEmpty;
  void dismissGuestMerge() {
    _guest = {};
    notifyListeners();
  }

  Future<void> mergeGuestCollections() async {
    if (!hasGuestCollections) return;
    final generation = _generation;
    for (final entry in _guest.entries) {
      final key = entry.key;
      final guest = Map<String, dynamic>.from(entry.value as Map);
      final current = state(key);
      if (guest['favourite'] == true && current['favourite'] != true) {
        _event(key, 'favourite', true);
      }
      final progress = guest['progress'] as Map?;
      final existing = current['progress'] as Map?;
      if (progress != null &&
          (existing == null ||
              (progress['started'] as num) > (existing['started'] as num))) {
        _event(key, 'progress', progress);
      }
      final keepLater = guest['later'] == true || current['later'] == true;
      if (guest['completed'] == true && current['completed'] != true) {
        _event(key, 'complete', true);
      }
      if (keepLater && state(key)['later'] != true) _event(key, 'later', true);
    }
    await _writes;
    if (generation != _generation || !_lastWriteSucceeded) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('article_collections_v1_guest');
    if (generation == _generation) dismissGuestMerge();
  }

  int _lastEventAt = 0;
  Timer? _retry;
  Timer? _scheduledSync;
  bool _needsRefresh = true;
  DateTime? _lastRefresh;
  Future<void> _writes = Future.value();
  bool _lastWriteSucceeded = true;
  String key(String lang, String id) => '${lang.toLowerCase()}:$id';
  Map<String, dynamic> state(String key) =>
      Map.unmodifiable(_states[key] ?? {});
  String get _storage => 'article_collections_v1_${_user ?? 'guest'}';

  Future<void> _switchUser() async {
    final user = _testUserId != null
        ? _testUserId!()
        : AuthService.shared?.currentUser?.id;
    if (_initialized && user == _user) {
      if (_canSync) unawaited(sync());
      return;
    }
    _initialized = true;
    final generation = ++_generation;
    _user = user;
    _loading = true;
    _remoteLoaded = false;
    _needsRefresh = true;
    _lastRefresh = null;
    _scheduledSync?.cancel();
    _scheduledSync = null;
    _guest = {};
    _states.clear();
    _pending = [];
    _duringLoad = [];
    _retry?.cancel();
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      if (generation != _generation) return;
      final data = jsonDecode(prefs.getString(_storage) ?? '{}') as Map;
      if (user != null) {
        final guest =
            jsonDecode(prefs.getString('article_collections_v1_guest') ?? '{}')
                as Map;
        _guest = Map<String, dynamic>.from(guest['states'] as Map? ?? {});
      }
      for (final entry in (data['states'] as Map? ?? {}).entries) {
        _states[entry.key as String] =
            Map<String, dynamic>.from(entry.value as Map);
      }
      _pending = (data['pending'] as List? ?? [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
    } catch (_) {}
    if (generation != _generation) return;
    _loading = false;
    for (final event in _duringLoad) {
      _apply(event);
      if (_user != null) _pending.add(event);
    }
    if (_duringLoad.isNotEmpty) _persist();
    _duringLoad = [];
    notifyListeners();
    unawaited(sync());
  }

  void _persist() {
    final key = _storage;
    final data = jsonEncode({'states': _states, 'pending': _pending});
    _writes = _writes.then((_) async {
      _lastWriteSucceeded = await (await SharedPreferences.getInstance()).setString(key, data);
    }).catchError((Object _) { _lastWriteSucceeded = false; });
  }

  void _apply(Map<String, dynamic> e) {
    final s = _states.putIfAbsent(e['key'] as String, () => {});
    switch (e['kind']) {
      case 'favourite':
      case 'later':
        s[e['kind'] as String] = e['value'];
        break;
      case 'progress':
        s['progress'] = e['value'];
        break;
      case 'complete':
        s['completed'] = true;
        s['later'] = false;
        break;
    }
  }

  void _event(String key, String kind, Object value) {
    final now = DateTime.now().millisecondsSinceEpoch;
    _lastEventAt = max(now, _lastEventAt + 1);
    final e = <String, dynamic>{
      'key': key,
      'kind': kind,
      'value': value,
      'at': _lastEventAt
    };
    _apply(e);
    if (_loading) {
      _duringLoad.add(e);
      notifyListeners();
      return;
    }
    if (_user != null) {
      var replaced = false;
      if (kind == 'progress' && !_syncing) {
        for (var i = _pending.length - 1; i >= 0; i--) {
          if (_pending[i]['key'] != key) continue;
          if (_pending[i]['kind'] == 'progress') {
            _pending[i] = e;
            replaced = true;
          }
          break;
        }
      }
      if (!replaced) _pending.add(e);
    }
    _persist();
    notifyListeners();
    if (kind == 'progress') {
      if (_user != null && _canSync) {
        _scheduledSync ??= Timer(const Duration(minutes: 1), () {
          _scheduledSync = null;
          unawaited(sync());
        });
      }
    } else {
      unawaited(sync());
    }
  }

  void favourite(String key) =>
      _event(key, 'favourite', state(key)['favourite'] != true);
  void later(String key) => _event(key, 'later', state(key)['later'] != true);
  void start(String key) {
    final p = state(key)['progress'] as Map?;
    if (p != null && (p['percent'] as num? ?? 0) < 100) return;
    final now = DateTime.now().millisecondsSinceEpoch;
    _event(key, 'progress', {
      'session': '${now}_${Random().nextInt(1 << 30)}',
      'started': now,
      'percent': 0,
      'anchor': 0
    });
  }

  void position(String key, double percent, int anchor) {
    final p = state(key)['progress'] as Map?;
    if (p == null || percent <= (p['percent'] as num? ?? 0)) return;
    _event(key, 'progress',
        {...p, 'percent': percent.clamp(0, 100), 'anchor': anchor});
    if (percent >= 100) _event(key, 'complete', true);
  }

  /// Refresh on resume at most once every five minutes. Local changes are
  /// posted immediately for explicit actions and at most once per minute for progress.
  Future<void> sync({bool refresh = false}) async {
    if (refresh && (_lastRefresh == null ||
        DateTime.now().difference(_lastRefresh!) >= const Duration(minutes: 5))) {
      _needsRefresh = true;
    }
    if (_loading || _syncing || _user == null || !_canSync ||
        (_pending.isEmpty && !_needsRefresh)) return;
    _scheduledSync?.cancel();
    _scheduledSync = null;
    _syncing = true;
    final generation = _generation;
    var succeeded = false;
    try {
      final dio = _testDio ?? ApiClient().dio;
      while (_pending.isNotEmpty && generation == _generation) {
        final event = _pending.first;
        final response = await dio.post('/api/user/article-collections', data: event);
        if (generation != _generation) return;
        _pending.removeAt(0);
        final row = response.data;
        if (row is Map && row['key'] == event['key'] && row['state'] is Map) {
          final key = event['key'] as String;
          if (!_pending.any((e) => e['key'] == key)) {
            _states[key] = Map<String, dynamic>.from(row['state'] as Map);
          }
        } else {
          _needsRefresh = true;
        }
        _persist();
      }
      if (_needsRefresh) {
        final response = await dio.get('/api/user/article-collections');
        if (generation != _generation) return;
        _states.clear();
        for (final row in response.data as List) {
          _states[row['key'] as String] =
              Map<String, dynamic>.from(row['state'] as Map);
        }
        for (final e in _pending) {
          _apply(e);
        }
        _needsRefresh = false;
        _lastRefresh = DateTime.now();
        _remoteLoaded = true;
      }
      _persist();
      notifyListeners();
      succeeded = true;
    } catch (_) {
      if (generation != _generation) return;
      _retry?.cancel();
      _retry = Timer(const Duration(seconds: 15), () => unawaited(sync()));
    } finally {
      _syncing = false;
      if (generation != _generation ||
          (succeeded && _pending.isNotEmpty && _scheduledSync == null)) {
        unawaited(sync());
      }
    }
  }
}
