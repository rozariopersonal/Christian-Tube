import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/profile/services/profile_settings_navigation.dart';
import 'package:mobile/features/profile/widgets/profile_settings_links.dart';
import 'package:mobile/features/admin/services/admin_pending_requests_service.dart';

void main() {
  test('legacy settings links resolve to standalone destinations', () {
    expect(legacyProfileSettingsLocation(Uri.parse('/settings')),
        '/profile/settings/appearance');
    expect(legacyProfileSettingsLocation(Uri.parse('/settings?tab=app')),
        '/profile/settings/app');
    expect(
        legacyProfileSettingsLocation(
            Uri.parse('/settings?tab=content&section=bible')),
        '/profile/settings/bible');
    expect(
        legacyProfileSettingsLocation(
            Uri.parse('/settings?tab=content&section=channels')),
        '/channels');
    expect(
        legacyProfileSettingsLocation(Uri.parse('/settings?tab=preferences')),
        '/profile/settings/language');
  });
  testWidgets('settings links retain order and push destinations',
      (tester) async {
    final theme = ThemeService();
    final router = GoRouter(routes: [
      GoRoute(
          path: '/',
          builder: (context, state) => Scaffold(
                body: SingleChildScrollView(
                    child: ProfileSettingsLinks(
                  isAdmin: false,
                  pendingRequests: AdminPendingRequestsService.instance,
                )),
              )),
      GoRoute(
          path: '/profile/settings/language',
          builder: (context, state) =>
              const Scaffold(body: Text('Language destination'))),
    ]);
    await tester.pumpWidget(
        MaterialApp.router(theme: theme.lightTheme, routerConfig: router));
    await tester.pumpAndSettle();
    final titles = [
      'Language',
      'Channels',
      'Ask AI settings',
      'Bible settings',
      'Word Feed settings',
      'Appearance',
      'App settings'
    ];
    for (var i = 1; i < titles.length; i++) {
      expect(tester.getTopLeft(find.text(titles[i])).dy,
          greaterThan(tester.getTopLeft(find.text(titles[i - 1])).dy));
    }
    await tester.tap(find.text('Language'));
    await tester.pumpAndSettle();
    expect(find.text('Language destination'), findsOneWidget);
    router.pop();
    await tester.pumpAndSettle();
    expect(find.text('Language'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    router.dispose();
    theme.dispose();
  });
}
