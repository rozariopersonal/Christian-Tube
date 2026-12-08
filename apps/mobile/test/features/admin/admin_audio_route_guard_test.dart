import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/services/admin_audio_route_guard.dart';

void main() {
  test('allows the admin audio processor route for admins', () {
    expect(adminAudioProcessorRedirect(true), isNull);
  });

  test('returns non-admin users to Profile', () {
    expect(adminAudioProcessorRedirect(false), '/profile');
  });
}
