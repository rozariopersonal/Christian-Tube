import 'package:flutter/foundation.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite/sqflite.dart';

import '../../../core/database/database_init.dart';

abstract class NotificationInboxStore {
  factory NotificationInboxStore.local() => kIsWeb
      ? BrowserNotificationInboxStore()
      : SqliteNotificationInboxStore();

  Future<String?> read(String scope);
  Future<void> write(String scope, String snapshot);
}

/// One atomic SQLite write per account/instance. Receipt history and the
/// offline inbox always come from the same committed snapshot.
class SqliteNotificationInboxStore implements NotificationInboxStore {
  SqliteNotificationInboxStore({DatabaseFactory? factory, String? path})
      : _factory = factory,
        _path = path;

  final DatabaseFactory? _factory;
  final String? _path;
  Future<Database>? _opening;

  Future<Database> _database() async {
    final pending = _opening ??= _open();
    try {
      return await pending;
    } catch (_) {
      if (identical(_opening, pending)) _opening = null;
      rethrow;
    }
  }

  Future<Database> _open() async {
    if (_factory == null) initPlatformDatabases();
    final factory = _factory ?? databaseFactory;
    final path = _path ??
        p.join(await factory.getDatabasesPath(), 'christian_tube_notifications.db');
    return factory.openDatabase(
      path,
      options: OpenDatabaseOptions(
        version: 1,
        onCreate: (db, _) => db.execute(
          'CREATE TABLE notification_inbox ('
          'scope TEXT PRIMARY KEY NOT NULL, snapshot TEXT NOT NULL)',
        ),
      ),
    );
  }

  @override
  Future<String?> read(String scope) async {
    final db = await _database();
    final rows = await db.query(
      'notification_inbox',
      columns: ['snapshot'],
      where: 'scope = ?',
      whereArgs: [scope],
      limit: 1,
    );
    return rows.isEmpty ? null : rows.single['snapshot'] as String?;
  }

  @override
  Future<void> write(String scope, String snapshot) async {
    final db = await _database();
    await db.insert(
      'notification_inbox',
      {'scope': scope, 'snapshot': snapshot},
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  @visibleForTesting
  Future<void> close() async {
    final pending = _opening;
    _opening = null;
    if (pending != null) await (await pending).close();
  }
}

/// Flutter web has no native SQLite factory. Keep one browser-local snapshot.
class BrowserNotificationInboxStore implements NotificationInboxStore {
  final SharedPreferencesAsync _prefs = SharedPreferencesAsync();

  String _key(String scope) => 'notification_inbox_v1:$scope';

  @override
  Future<String?> read(String scope) => _prefs.getString(_key(scope));

  @override
  Future<void> write(String scope, String snapshot) =>
      _prefs.setString(_key(scope), snapshot);
}
