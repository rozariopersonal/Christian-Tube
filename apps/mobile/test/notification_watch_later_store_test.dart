import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/services/notification_watch_later_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('background taps replay once for the correct account and app', () async {
    final store = NotificationWatchLaterStore();
    final video = Video.fromJson({'id': 'video', 'title': 'A video'});
    for (var tap = 0; tap < 2; tap++) {
      await store.enqueue(
        instanceId: 'christian', accountId: 'alice', video: video, notificationId: 42,
      );
    }
    final events = <String>[];
    Future<void> replay(String app, String account) => store.replay(
      instanceId: app, accountId: account, isCurrentAccount: () => true,
      save: (item) async { events.add('save:${item.id}'); return true; },
      markRead: (id) async { events.add('read:$id'); return true; },
      dismiss: (id) async { events.add('dismiss:$id'); },
    );
    await replay('christian', 'bob');
    await replay('centum', 'alice');
    expect(events, isEmpty);
    await replay('christian', 'alice');
    await replay('christian', 'alice');
    expect(events, ['save:video', 'read:video', 'dismiss:42']);
  });

  test('failed saves and account switches do not mark as read or dismiss', () async {
    final store = NotificationWatchLaterStore();
    await store.enqueue(
      instanceId: 'christian', accountId: 'alice',
      video: Video.fromJson({'id': 'video'}), notificationId: 1,
    );
    var active = true;
    var saved = false;
    var changeAccountWhileSaving = false;
    final events = <String>[];
    Future<void> replay() => store.replay(
      instanceId: 'christian', accountId: 'alice', isCurrentAccount: () => active,
      save: (_) async {
        if (changeAccountWhileSaving) active = false;
        return saved;
      },
      markRead: (_) async { events.add('read'); return true; },
      dismiss: (_) async { events.add('dismiss'); },
    );
    await replay();
    expect(events, isEmpty);
    saved = true;
    changeAccountWhileSaving = true;
    await replay();
    expect(events, isEmpty);
    active = true;
    changeAccountWhileSaving = false;
    await replay();
    expect(events, ['read', 'dismiss']);
  });
}
