import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/api/api_client.dart';
import '../../auth/auth_service.dart';

/// Account scoped article state with a durable outbox.
class ArticleCollections extends ChangeNotifier {
  static final instance = ArticleCollections._();
  ArticleCollections._() {
    AuthService.shared?.addListener(_onAuthChanged);
    _ready = _switchUser();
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
  int _lastEventAt = 0;
  Timer? _retry;
  Future<void> _writes = Future.value();
  String key(String lang, String id) => '${lang.toLowerCase()}:$id';
  Map<String, dynamic> state(String key) =>
      Map.unmodifiable(_states[key] ?? {});
  String get _storage => 'article_collections_v1_${_user ?? 'guest'}';

  Future<void> _switchUser() async {
    final user = AuthService.shared?.currentUser?.id;
    if (_initialized && user == _user) {
      if (AuthService.shared?.canSync ?? false) unawaited(sync());
      return;
    }
    _initialized = true;
    final generation = ++_generation;
    _user = user;
    _loading = true;
    _states.clear();
    _pending = [];
    _duringLoad = [];
    _retry?.cancel();
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      if (generation != _generation) return;
      final data = jsonDecode(prefs.getString(_storage) ?? '{}') as Map;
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
      await (await SharedPreferences.getInstance()).setString(key, data);
    }).catchError((Object _) {});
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
    if (_user != null) _pending.add(e);
    _persist();
    notifyListeners();
    unawaited(sync());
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

  Future<void> sync() async {
    if (_loading ||
        _syncing ||
        _user == null ||
        !(AuthService.shared?.canSync ?? false)) return;
    _syncing = true;
    final generation = _generation;
    var succeeded = false;
    try {
      final dio = ApiClient().dio;
      while (_pending.isNotEmpty && generation == _generation) {
        final event = _pending.first;
        await dio.post('/api/user/article-collections', data: event);
        if (generation != _generation) return;
        _pending.removeAt(0);
        _persist();
      }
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
      _persist();
      notifyListeners();
      succeeded = true;
    } catch (_) {
      _retry?.cancel();
      _retry = Timer(const Duration(seconds: 15), () => unawaited(sync()));
    } finally {
      _syncing = false;
      if (generation != _generation || (succeeded && _pending.isNotEmpty))
        unawaited(sync());
    }
  }
}
