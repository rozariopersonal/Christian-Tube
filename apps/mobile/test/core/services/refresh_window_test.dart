import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/refresh_window.dart';

void main() {
  test('successful refreshes stay fresh until expiry and reset per session',
      () {
    var now = DateTime.utc(2026);
    final window = RefreshWindow(
      maxAge: const Duration(minutes: 5),
      clock: () => now,
    );
    expect(window.canRefresh, isTrue);
    window.startAttempt();
    expect(window.canRefresh, isFalse);
    window.markSuccess();
    now = now.add(const Duration(minutes: 5) - const Duration(milliseconds: 1));
    expect(window.isFresh, isTrue);
    now = now.add(const Duration(milliseconds: 1));
    expect(window.canRefresh, isTrue);
    window.markSuccess();
    window.reset();
    expect(window.isFresh, isFalse);
    expect(window.canRefresh, isTrue);
  });

  test(
      'failed attempts back off briefly and clock rollback does not lock refresh',
      () {
    var now = DateTime.utc(2026);
    final window =
        RefreshWindow(maxAge: const Duration(minutes: 5), clock: () => now);
    window.startAttempt();
    now = now.add(const Duration(seconds: 29));
    expect(window.canRefresh, isFalse);
    now = now.add(const Duration(seconds: 1));
    expect(window.canRefresh, isTrue);
    window.startAttempt();
    now = now.subtract(const Duration(minutes: 1));
    expect(window.canRefresh, isTrue);
  });
}
