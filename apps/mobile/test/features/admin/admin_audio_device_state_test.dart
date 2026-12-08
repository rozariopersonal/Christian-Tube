import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/services/admin_audio_background_coordinator.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('loads an idle device run snapshot when none has been recorded',
      () async {
    final snapshot =
        await AdminAudioBackgroundCoordinator.instance.loadRunSnapshot();

    expect(snapshot.running, isFalse);
    expect(snapshot.status, 'Idle');
    expect(snapshot.total, 0);
  });

  test('stop request persists so a background isolate can stop after its job',
      () async {
    final coordinator = AdminAudioBackgroundCoordinator.instance;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt('admin_audio_run_total', 2);
    await prefs.setInt('admin_audio_run_completed', 1);

    await coordinator.requestStop();
    final snapshot = await coordinator.loadRunSnapshot();

    expect(prefs.getBool('admin_audio_stop_requested'), isTrue);
    expect(snapshot.running, isTrue);
    expect(snapshot.status, 'Stopping after current video');
    expect(snapshot.completed, 1);
    expect(snapshot.total, 2);
  });

  test('records background run failures as stopped device state', () async {
    final coordinator = AdminAudioBackgroundCoordinator.instance;

    await coordinator.recordRunFailure(StateError('upload unavailable'));
    final snapshot = await coordinator.loadRunSnapshot();

    expect(snapshot.running, isFalse);
    expect(
        snapshot.status, contains('Run failed: Bad state: upload unavailable'));
  });
}
