import 'package:flutter/foundation.dart';

import 'package:mobile/features/sermon_moments/services/search_history_service.dart';

@immutable
class SearchHistoryState {
  final SearchHistoryScope scope;
  final List<String> items;
  const SearchHistoryState({
    this.scope = SearchHistoryScope.video,
    this.items = const [],
  });
}

class SearchHistoryController extends ChangeNotifier {
  final SearchHistoryService _service;
  SearchHistoryController({SearchHistoryService? service})
      : _service = service ?? const SearchHistoryService();

  SearchHistoryState _state = const SearchHistoryState();
  SearchHistoryState get state => _state;

  void _set(SearchHistoryScope scope, List<String> items) {
    _state = SearchHistoryState(scope: scope, items: List.unmodifiable(items));
    notifyListeners();
  }

  Future<void> load() async =>
      _set(_state.scope, await _service.load(_state.scope));

  Future<void> setScope(SearchHistoryScope scope) async =>
      _set(scope, await _service.load(scope));

  Future<void> submit(String query) async =>
      _set(_state.scope, await _service.add(_state.scope, query));

  Future<void> remove(String query) async =>
      _set(_state.scope, await _service.remove(_state.scope, query));

  Future<void> clear() async {
    await _service.clear(_state.scope);
    _set(_state.scope, const []);
  }

  List<String> suggestions(String prefix) {
    final p = prefix.trim().toLowerCase();
    if (p.isEmpty) return _state.items;
    return _state.items.where((e) => e.toLowerCase().startsWith(p)).toList();
  }
}
