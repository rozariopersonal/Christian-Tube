import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/profile/profile_screen.dart';
import 'package:mobile/features/profile/user_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('profile exposes clear account actions and confirms sign-out',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    const user = User(
      id: 'profile-user',
      email: 'profile@example.com',
      displayName: 'Profile User',
    );
    final authService = AuthService(
      registerAsShared: false,
      skipInitialLoad: true,
      initialUserForTesting: user,
    );
    final themeService = ThemeService();

    await tester.pumpWidget(
      MaterialApp(
        theme: themeService.lightTheme,
        home: ProfileScreen(
          authService: authService,
          userService: UserService(),
          channelService: ChannelService(),
          themeService: themeService,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
        find.widgetWithText(OutlinedButton, 'Switch account'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Sign out'), findsOneWidget);

    await tester.tap(find.widgetWithText(FilledButton, 'Sign out'));
    await tester.pumpAndSettle();
    expect(find.text('Sign out and clear this device?'), findsOneWidget);

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(authService.currentUser, user);

    await tester.pumpWidget(const SizedBox.shrink());
    authService.dispose();
    themeService.dispose();
  });
}
