import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/services/user_sync_service.dart';

enum SearchHistoryScope { video, moments, bible }

class SearchHistoryService {
  static const int maxItems = 20;
  const SearchHistoryService();

  String _key(SearchHistoryScope s) => 'search_history_${s.name}';

  Future<List<String>> load(SearchHistoryScope scope) async {
    final p = await SharedPreferences.getInstance();
    final local = p.getStringList(_key(scope)) ?? <String>[];
    if (scope != SearchHistoryScope.video) return local;
    final remote = UserSyncService.instance.remoteState;
    if (remote == null || remote['videoSearches'] is! List) return local;

    final remoteList = remote['videoSearches'] as List;
    final tombstones =
        (remote['videoSearchTombstones'] as Map?)?.cast<String, dynamic>() ??
            <String, dynamic>{};
    final pending = UserSyncService.instance.pendingOps;
    final byKey = <String, ({String query, int updatedAt})>{};

    for (final raw in remoteList) {
      if (raw is! Map) continue;
      final q = (raw['query'] as String?)?.trim() ?? '';
      final ts = (raw['updatedAt'] as num?)?.toInt() ?? 0;
      if (q.isNotEmpty) {
        byKey[q.toLowerCase()] = (query: q, updatedAt: ts);
      }
    }

    for (final localQ in local) {
      final key = localQ.trim().toLowerCase();
      if (key.isEmpty) continue;
      final op = pending['${UserSyncService.videoSearchType}:$key'];
      final tombTs = (tombstones[key] as num?)?.toInt() ?? 0;
      if (op != null) {
        if (op.isDeleted == true) {
          byKey.remove(key);
        } else {
          byKey[key] = (query: localQ, updatedAt: op.clientUpdatedAt);
        }
      } else if (!byKey.containsKey(key) && tombTs == 0) {
        byKey[key] = (query: localQ, updatedAt: 0);
      }
    }

    for (final op in pending.values) {
      if (op.kind == 'watch_item' &&
          op.itemType == UserSyncService.videoSearchType &&
          op.isDeleted == true) {
        byKey.remove(op.itemId);
      }
    }

    final merged = byKey.values.toList()
      ..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
    final result = merged.map((e) => e.query).take(maxItems).toList();
    await _save(scope, result);
    return result;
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
    if (scope == SearchHistoryScope.video) {
      await UserSyncService.instance.enqueueWatchItem(
        itemType: UserSyncService.videoSearchType,
        itemId: q.toLowerCase(),
        payloadJson: jsonEncode({'query': q}),
        isDeleted: false,
      );
    }
    return next;
  }

  Future<List<String>> remove(SearchHistoryScope scope, String query) async {
    final q = query.trim().toLowerCase();
    final next =
        (await load(scope)).where((e) => e.toLowerCase() != q).toList();
    await _save(scope, next);
    if (scope == SearchHistoryScope.video && q.isNotEmpty) {
      await UserSyncService.instance.enqueueWatchItem(
        itemType: UserSyncService.videoSearchType,
        itemId: q,
        isDeleted: true,
      );
    }
    return next;
  }

  Future<void> clear(SearchHistoryScope scope) async {
    if (scope == SearchHistoryScope.video) {
      final current = await load(scope);
      for (final item in current) {
        final key = item.trim().toLowerCase();
        if (key.isEmpty) continue;
        await UserSyncService.instance.enqueueWatchItem(
          itemType: UserSyncService.videoSearchType,
          itemId: key,
          isDeleted: true,
        );
      }
    }
    final p = await SharedPreferences.getInstance();
    await p.remove(_key(scope));
  }

  Future<void> _save(SearchHistoryScope scope, List<String> items) async {
    final p = await SharedPreferences.getInstance();
    await p.setStringList(_key(scope), items);
  }
}

