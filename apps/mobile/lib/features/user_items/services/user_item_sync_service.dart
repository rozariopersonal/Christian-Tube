import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile/core/api/api_client.dart';
import 'package:mobile/core/services/refresh_window.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/bible/models/bible_bookmark.dart';
import 'package:mobile/features/bible/models/bible_highlight.dart';
import 'package:mobile/features/bible/services/bible_bookmark_service.dart';
import 'package:mobile/features/bible/services/bible_highlight_service.dart';
import 'package:mobile/shared/annotations/user_item.dart';
import 'package:mobile/shared/annotations/user_item_repository.dart';
import 'package:mobile/shared/models/note.dart';
import 'package:mobile/shared/services/note_service.dart';

/// Orchestrates per-user annotation persistence: the authenticated tier of the
/// highlights / bookmarks / notes stores and sync with the backend database.
///
/// **Two-tier storage rule** (AGENTS.md-compatible, user contract):
/// - Pre-auth: device-local only (never uploaded — highlights live in the
///   bible SQLite/prefs store, bookmarks and notes in their device stores).
/// - Authenticated: every item becomes a [UserItem] row scoped by `user_id` in
///   the local `user_items` database AND is synchronized to the backend
///   (`POST/GET /user/items`). On sign-in, device-local data is re-homed into
///   the account (UUIDs/createdAt preserved, `updatedAt` bumped so it wins),
///   pushed, then the device stores are cleared.
///
/// Sync contract: items mutate `updated_at` (LWW conflict key). Writes are
/// pushed when `updated_at > lastSyncedAt` (per-user cursor in prefs). Pulls
/// use `after=<cursor>` and merge by [DateTime]-LWW; soft-deleted (`deleted`)
/// notes are tombstoned through push, then purged locally after ack. All
/// network failures degrade silently — the local user tier stays fully usable
/// offline and sync resumes on the next trigger.
///
/// Known limitation: highlights/bookmarks are full-list stores on the device.
/// Because row ids change when a range is edited, a pushed dirty row can't
/// express "the old row no longer exists", so a deletion made on device A can
/// briefly reappear on device B until it is edited again. A type-level replace
/// mode on the backend would close this; until then this is the documented
/// trade-off of the per-row LWW contract.
class UserItemSyncService {
  UserItemSyncService._({
    Dio? dio,
    UserItemRepository? repository,
    DateTime Function()? clock,
    bool Function()? canSyncCheck,
  })  : _canSyncOverride = canSyncCheck,
        _dio = dio ?? ApiClient().dio,
        _repository = repository ?? UserItemRepository.instance,
        _resumeWindow = RefreshWindow(maxAge: const Duration(minutes: 5), clock: clock);

  static final UserItemSyncService instance = UserItemSyncService._();

  @visibleForTesting
  factory UserItemSyncService.forTesting({
    required Dio dio,
    required UserItemRepository repository,
    DateTime Function()? clock,
    bool Function()? canSyncCheck,
  }) => UserItemSyncService._(
    dio: dio, repository: repository, clock: clock, canSyncCheck: canSyncCheck,
  );

  final Dio _dio;
  final UserItemRepository _repository;
  final bool Function()? _canSyncOverride;

  AuthService? _auth;
  String? _currentUserId;
  bool _wasExpired = false;
  bool _attached = false;
  bool _pushing = false;
  bool _needsRepush = false;
  Timer? _pushDebounce;
  final RefreshWindow _resumeWindow;
  Future<void>? _pullInFlight;
  String? _pullUser;
  final Set<String> _rehomeLock = <String>{};

  /// The signed-in account id, or null when in the pre-auth device tier.
  String? get currentUserId => _currentUserId;

  /// Whether facades should route through the per-user `user_items` store.
  bool get isUserTierActive => _currentUserId != null && _currentUserId!.isNotEmpty;

  Future<void> clearForSignOut() async {
    final uid = _currentUserId;
    _currentUserId = null;
    _resumeWindow.reset();
    _pullInFlight = null;
    _pullUser = null;
    _pushDebounce?.cancel();
    _pushDebounce = null;
    if (uid != null && uid.isNotEmpty) {
      try {
        await _repository.clearUser(uid);
        final prefs = await SharedPreferences.getInstance();
        await prefs.remove('user_items_cursor_v1_$uid');
      } catch (_) {}
    }
  }

  bool get _canSync =>
      _canSyncOverride?.call() ?? _auth?.canSync ?? (AuthService.shared?.canSync ?? true);

  Future<void> pullOnResume() async {
    if (!_resumeWindow.canRefresh) {
      final uid = _currentUserId;
      if (uid != null && _canSync) await _pushDirty(uid);
      return;
    }
    await pullAndPush();
  }

  Future<void> pullAndPush() async {
    final uid = _currentUserId;
    if (uid == null || uid.isEmpty || !_canSync) return;
    await _pullAndMerge(uid);
    await _pushDirty(uid);
  }

  @visibleForTesting
  void setUserIdForTest(String? userId) {
    _currentUserId = (userId == null || userId.isEmpty) ? null : userId;
    _resumeWindow.reset();
    _pullInFlight = null;
    _pullUser = null;
  }

  /// Subscribes to [auth] so sign-in/out drives re-home + sync. Call once from
  /// app bootstrap. Safe to call repeatedly.
  void attachTo(AuthService auth) {
    _auth = auth;
    if (_attached) return;
    _attached = true;
    auth.addListener(_onAuthChanged);
    // Late-bound so AuthService's async storage restore is captured too.
    Future<void>.microtask(_onAuthChanged);
  }

  Future<void> _onAuthChanged() async {
    final user = _auth?.currentUser;
    final userId = user?.id ?? '';
    final expired = _auth?.sessionExpired ?? false;
    final recovered = _wasExpired && !expired;
    _wasExpired = expired;

    if (userId == _currentUserId && userId.isNotEmpty) {
      if (recovered) {
        unawaited(pullAndPush());
      }
      return;
    }

    // Snapshot the device tier BEFORE routing flips to the user tier.
    var deviceHighlights = <BibleHighlight>[];
    var deviceBookmarks = <BibleBookmark>[];
    var deviceNotes = <Note>[];
    try {
      deviceHighlights = await BibleHighlightService().loadDeviceHighlights();
      deviceBookmarks = await BibleBookmarkService().loadDeviceBookmarks();
      deviceNotes = await NoteService.instance.loadAllDeviceNotes();
    } catch (e) {
      debugPrint('UserItemSyncService device snapshot warning: $e');
    }

    _resumeWindow.reset();
    _pullInFlight = null;
    _pullUser = null;
    _currentUserId = (userId.isEmpty) ? null : userId;
    if (_currentUserId == null) return;

    unawaited(_rehomeAndSync(userId, deviceHighlights, deviceBookmarks, deviceNotes));
  }

  Future<void> _rehomeAndSync(
    String userId,
    List<BibleHighlight> deviceHighlights,
    List<BibleBookmark> deviceBookmarks,
    List<Note> deviceNotes,
  ) async {
    if (!_rehomeLock.add(userId)) return;
    try {
      final items = <UserItem>[
        ...deviceHighlights.expand((h) => UserItem.fromBibleHighlight(h, userId)),
        ...deviceBookmarks.map((b) => UserItem.fromBibleBookmark(b, userId)),
        ...deviceNotes.map((n) => UserItem.fromNote(n, userId)),
      ];
      if (items.isNotEmpty) {
        final now = DateTime.now().toUtc();
        await _repository.insertOrReplace(
            userId, items.map((i) => i.copyWith(updatedAt: now)).toList());
        await BibleHighlightService().clearDeviceHighlights();
        await BibleBookmarkService().clearDeviceBookmarks();
        await NoteService.instance.clearDeviceNotes();
      }
      if (_canSync) {
        await _pushDirty(userId);
        await _pullAndMerge(userId);
      }
    } catch (e) {
      debugPrint('UserItemSyncService re-home warning: $e');
    } finally {
      _rehomeLock.remove(userId);
    }
  }

  /// Debounced hook for facades after any user-tier write.
  void schedulePush() {
    if (!isUserTierActive) return;
    _pushDebounce?.cancel();
    _pushDebounce = Timer(const Duration(seconds: 4), () {
      final userId = _currentUserId;
      if (userId == null) return;
      unawaited(_pushDirty(userId));
    });
  }

  Future<String?> _loadCursor(String userId) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('user_items_cursor_v1_$userId');
    if (raw == null || raw.isEmpty) return null;
    return raw;
  }

  Future<void> _saveCursor(String userId, DateTime cursor) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
        'user_items_cursor_v1_$userId', cursor.toUtc().toIso8601String());
  }

  Future<void> _pushDirty(String userId) async {
    if (!_canSync) return;
    if (_pushing) {
      _needsRepush = true;
      return;
    }
    _pushing = true;
    try {
      final rawCursor = await _loadCursor(userId);
      final since = DateTime.tryParse(rawCursor ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0);
      final dirty = await _repository.loadDirtySince(userId, since);
      if (dirty.isEmpty) return;

      await _dio.post('/user/items', data: {
        'userId': userId,
        'userEmail': _auth?.currentUser?.email,
        'items': dirty.map((i) => i.toJson()).toList(),
      });

      DateTime maxTs = since;
      for (final i in dirty) {
        if (i.updatedAt.isAfter(maxTs)) maxTs = i.updatedAt;
      }
      await _saveCursor(userId, maxTs);
      // Purge ONLY the tombstones acked by this batch. A wholesale purge could
      // delete a tombstone created after the window was snapshot but before the
      // POST landed, losing that deletion on other devices forever.
      for (final i in dirty) {
        if (i.deleted) {
          await _repository.remove(userId, i.id);
        }
      }
    } catch (e) {
      debugPrint('UserItemSyncService push non-blocking warning: $e');
    } finally {
      _pushing = false;
      if (_needsRepush) {
        _needsRepush = false;
        unawaited(_pushDirty(userId));
      }
    }
  }

  Future<void> _pullAndMerge(String userId) {
    if (_pullUser == userId && _pullInFlight != null) {
      return _pullInFlight!;
    }
    _pullUser = userId;
    _resumeWindow.startAttempt();
    final request = _performPullAndMerge(userId);
    _pullInFlight = request;
    return request.whenComplete(() {
      if (identical(_pullInFlight, request)) {
        _pullInFlight = null;
        _pullUser = null;
      }
    });
  }

  Future<void> _performPullAndMerge(String userId) async {
    final rawCursor = await _loadCursor(userId);
    try {
      final response = await _dio.get('/user/items', queryParameters: {
        'userId': userId,
        if (rawCursor != null) 'after': rawCursor,
      });
      if (response.statusCode != 200 || response.data is! Map<String, dynamic> ||
          _currentUserId != userId) return;
      final data = response.data as Map<String, dynamic>;
      if (data['items'] is! List) return;
      final rawItems = data['items'] as List<dynamic>;
      final remote = rawItems
          .map((e) => UserItem.fromJson(e as Map<String, dynamic>))
          .where((i) => i.userId == userId)
          .toList();
      final local = remote.isEmpty ? <UserItem>[] : await _repository.loadAll(userId);
      if (_currentUserId != userId) return;
      final localById = <String, UserItem>{for (final i in local) i.id: i};

      final toUpsert = <UserItem>[];
      final toDelete = <String>[];
      for (final r in remote) {
        if (r.deleted) {
          toDelete.add(r.id);
          continue;
        }
        final l = localById[r.id];
        if (l == null || !r.updatedAt.isBefore(l.updatedAt)) {
          toUpsert.add(r.copyWith(userId: userId));
        }
      }
      for (final id in toDelete) {
        await _repository.remove(userId, id);
      }
      if (toUpsert.isNotEmpty) {
        await _repository.insertOrReplace(userId, toUpsert);
      }

      final cursorRaw = data['updatedAt'] as String?;
      final serverTimeMs = (data['serverTime'] as num?)?.toInt();
      final cursor = DateTime.tryParse(cursorRaw ?? '') ??
          (serverTimeMs != null && serverTimeMs > 0
              ? DateTime.fromMillisecondsSinceEpoch(serverTimeMs, isUtc: true)
              : null);
      if (cursor != null && _currentUserId == userId) {
        final current = DateTime.tryParse(rawCursor ?? '');
        if (current == null || cursor.isAfter(current)) {
          await _saveCursor(userId, cursor);
        }
      }
      if (_currentUserId == userId) _resumeWindow.markSuccess();
    } catch (e) {
      debugPrint('UserItemSyncService pull non-blocking warning: $e');
    }
  }
}