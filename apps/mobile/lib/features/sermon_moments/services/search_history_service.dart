import 'package:shared_preferences/shared_preferences.dart';

enum SearchHistoryScope { video, moments, bible }

class SearchHistoryService {
  static const int maxItems = 20;
  const SearchHistoryService();

  String _key(SearchHistoryScope s) => 'search_history_${s.name}';

  Future<List<String>> load(SearchHistoryScope scope) async {
    final p = await SharedPreferences.getInstance();
    return p.getStringList(_key(scope)) ?? <String>[];
  }

  Future<List<String>> add(SearchHistoryScope scope, String query) async {
    final q = query.trim();
    final current = await load(scope);
    if (q.isEmpty) return current;
    final next = [
      q,
      ...current.where((e) => e.toLowerCase() != q.toLowerCase()),
    ].take(maxItems).toList();
    await _save(scope, next);
    return next;
  }

  Future<List<String>> remove(SearchHistoryScope scope, String query) async {
    final q = query.trim().toLowerCase();
    final next =
        (await load(scope)).where((e) => e.toLowerCase() != q).toList();
    await _save(scope, next);
    return next;
  }

  Future<void> clear(SearchHistoryScope scope) async {
    final p = await SharedPreferences.getInstance();
    await p.remove(_key(scope));
  }

  Future<void> _save(SearchHistoryScope scope, List<String> items) async {
    final p = await SharedPreferences.getInstance();
    await p.setStringList(_key(scope), items);
  }
}

