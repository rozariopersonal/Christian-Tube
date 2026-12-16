import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/notifications/services/notification_inbox_store.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

void main() {
  setUpAll(sqfliteFfiInit);

  test('one SQLite snapshot survives reopen without crossing accounts', () async {
    final dir = await Directory.systemTemp.createTemp('notification-inbox-');
    final file = p.join(dir.path, 'inbox.db');
    SqliteNotificationInboxStore openStore() =>
        SqliteNotificationInboxStore(factory: databaseFactoryFfi, path: file);

    final first = openStore();
    const accountA = 'christian_tube:user-a';
    const accountB = 'christian_tube:user-b';
    const otherBrand = 'centum_academy:user-a';
    await first.write(accountA, '{"seen":["v1"],"read":[]}');
    await first.write(accountA, '{"seen":["v1"],"read":["v1"]}');
    await first.write(accountB, '{"seen":["v2"],"read":[]}');
    await first.close();

    final second = openStore();
    try {
      expect(await second.read(accountA), '{"seen":["v1"],"read":["v1"]}');
      expect(await second.read(accountB), '{"seen":["v2"],"read":[]}');
      expect(await second.read(otherBrand), isNull);
    } finally {
      await second.close();
      await dir.delete(recursive: true);
    }
  });
}
