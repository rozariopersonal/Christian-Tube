import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/profile/profile_screen.dart';
import 'package:mobile/features/profile/user_service.dart';

class _ProfileAuthService extends AuthService {
  _ProfileAuthService(User initialUser)
      : _profileUser = initialUser,
        super(
          registerAsShared: false,
          skipInitialLoad: true,
          initialUserForTesting: initialUser,
        );

  User? _profileUser;
  int signOutCount = 0;

  @override
  User? get currentUser => _profileUser;

  @override
  bool get isAdmin => false;

  @override
  bool get isLoading => false;

  @override
  Future<User?> signInWithGoogle({
    AccountSwitchConfirmCallback? onConfirmAccountSwitch,
  }) async {
    final currentUser = _profileUser;
    if (currentUser == null || onConfirmAccountSwitch == null) return null;

    const nextUser = User(
      id: 'next-user',
      email: 'next@example.com',
      displayName: 'Next User',
    );
    if (!await onConfirmAccountSwitch(currentUser, nextUser)) return null;

    await signOut();
    _profileUser = nextUser;
    notifyListeners();
    return nextUser;
  }

  @override
  Future<User?> switchGoogleAccount({
    required AccountSwitchConfirmCallback onConfirmAccountSwitch,
  }) =>
      signInWithGoogle(onConfirmAccountSwitch: onConfirmAccountSwitch);

  @override
  Future<void> signOut() async {
    signOutCount++;
    _profileUser = null;
    notifyListeners();
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('profile confirms account switch and sign-out', (tester) async {
    SharedPreferences.setMockInitialValues({});
    const user = User(
      id: 'profile-user',
      email: 'profile@example.com',
      displayName: 'Profile User',
    );
    final authService = _ProfileAuthService(user);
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

    await tester.tap(find.widgetWithText(OutlinedButton, 'Switch account'));
    await tester.pumpAndSettle();
    expect(find.text('Switch account?'), findsOneWidget);
    expect(
      find.textContaining('Continue as next@example.com?'),
      findsOneWidget,
    );
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(authService.currentUser, user);
    expect(authService.signOutCount, 0);

    await tester.tap(find.widgetWithText(OutlinedButton, 'Switch account'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Switch account').last);
    await tester.pumpAndSettle();
    expect(authService.currentUser?.id, 'next-user');
    expect(authService.signOutCount, 1);

    await tester.tap(find.widgetWithText(FilledButton, 'Sign out'));
    await tester.pumpAndSettle();
    expect(find.text('Sign out and clear this device?'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(authService.currentUser?.id, 'next-user');

    await tester.tap(find.widgetWithText(FilledButton, 'Sign out'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign out and clear data'));
    await tester.pumpAndSettle();
    expect(authService.currentUser, isNull);
    expect(authService.signOutCount, 2);

    await tester.tap(find.text('Continue with Google'));
    await tester.pumpAndSettle();
    expect(authService.currentUser, isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    authService.dispose();
    themeService.dispose();
  });
}
