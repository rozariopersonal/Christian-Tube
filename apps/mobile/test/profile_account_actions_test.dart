import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/profile/profile_screen.dart';
import 'package:mobile/features/profile/user_service.dart';
import 'package:mobile/features/whats_new/controllers/whats_new_controller.dart';
import 'package:mobile/features/whats_new/models/whats_new_models.dart';
import 'package:mobile/features/whats_new/screens/whats_new_screen.dart';

class _ProfileAuthService extends AuthService {
  _ProfileAuthService(User initialUser, {bool admin = false})
      : _profileUser = initialUser,
        _admin = admin,
        super(
          registerAsShared: false,
          skipInitialLoad: true,
          initialUserForTesting: initialUser,
        );

  User? _profileUser;
  final bool _admin;
  int signOutCount = 0;
  int switchCount = 0;
  int signInCount = 0;

  @override
  User? get currentUser => _profileUser;

  @override
  bool get isAdmin => _admin;

  @override
  bool get isLoading => false;

  @override
  Future<User?> signInWithGoogle({
    AccountSwitchConfirmCallback? onConfirmAccountSwitch,
  }) async {
    signInCount++;
    return null;
  }

  @override
  Future<User?> switchGoogleAccount({
    required AccountSwitchConfirmCallback onConfirmAccountSwitch,
  }) async {
    switchCount++;
    final currentUser = _profileUser;
    if (currentUser == null) return null;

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
  Future<void> signOut() async {
    signOutCount++;
    _profileUser = null;
    notifyListeners();
  }
}

class _FakeWhatsNewController extends WhatsNewController {
  WhatsNewRelease? release;
  bool fail = false;

  @override
  Future<WhatsNewRelease?> loadLatest() async {
    if (fail) throw StateError('Unavailable');
    return release;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('profile opens update notes without a help hub', (tester) async {
    SharedPreferences.setMockInitialValues({});
    const user = User(
      id: 'profile-user',
      email: 'profile@example.com',
      displayName: 'Profile User',
    );
    final notes = _FakeWhatsNewController();
    final themeService = ThemeService();
    final router = GoRouter(routes: [
      GoRoute(
        path: '/',
        builder: (_, __) => ProfileScreen(
          authService: _ProfileAuthService(user),
          userService: UserService(),
          channelService: ChannelService(),
          themeService: themeService,
          whatsNewController: notes,
        ),
      ),
      GoRoute(
        path: '/bible',
        builder: (_, __) => const Scaffold(body: Text('Bible destination')),
      ),
    ]);
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(theme: themeService.lightTheme, routerConfig: router),
    );
    await tester.pumpAndSettle();
    final entry = find.text('What’s New');
    await tester.scrollUntilVisible(entry, 400);
    expect(find.text('Help & Guides'), findsNothing);
    await tester.tap(entry);
    await tester.pumpAndSettle();
    expect(find.text('Update notes are unavailable right now.'), findsOneWidget);

    notes.fail = true;
    await tester.tap(entry);
    await tester.pumpAndSettle();
    expect(find.text('Update notes are unavailable right now.'), findsOneWidget);
    notes.fail = false;
    notes.release = const WhatsNewRelease(
      version: '1.0.0',
      showOnUpdate: true,
      items: [
        WhatsNewItem(
          id: 'bible',
          badge: WhatsNewBadge.improved,
          title: 'Bible update',
          summary: 'Updated reader',
          detail: 'Read the Bible.',
          action: WhatsNewAction(label: 'Open Bible', route: '/bible'),
        ),
      ],
    );
    await tester.tap(entry);
    await tester.pumpAndSettle();
    expect(find.byType(WhatsNewScreen), findsOneWidget);
    await tester.tap(find.text('Open Bible →'));
    await tester.pumpAndSettle();
    expect(find.text('Bible destination'), findsOneWidget);
    router.pop();
    await tester.pumpAndSettle();
    expect(entry, findsOneWidget);
  });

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

    expect(find.widgetWithText(FilledButton, 'Switch account'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Sign out'), findsOneWidget);

    await tester.tap(find.widgetWithText(FilledButton, 'Switch account'));
    await tester.pumpAndSettle();
    expect(find.text('Switch account?'), findsOneWidget);
    expect(authService.switchCount, 1);
    expect(authService.signInCount, 0);
    expect(
      find.textContaining('Continue as next@example.com?'),
      findsOneWidget,
    );
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(authService.currentUser, user);
    expect(authService.signOutCount, 0);

    await tester.tap(find.widgetWithText(FilledButton, 'Switch account'));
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

    await tester.pumpWidget(const SizedBox.shrink());
    authService.dispose();
    themeService.dispose();
  });

  testWidgets(
      'admin profile shows ADMIN badge and User Management without legacy items at 320px',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(320, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    const adminUser = User(
      id: 'admin-1',
      email: 'admin@example.com',
      displayName: 'Admin User',
    );
    final authService = _ProfileAuthService(adminUser, admin: true);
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

    expect(find.text('ADMIN'), findsOneWidget);
    expect(find.text('Admin Console'), findsOneWidget);
    expect(find.text('User Management'), findsOneWidget);
    expect(find.text('Audio Processor Report'), findsNothing);
    expect(find.text('Promote to Production'), findsNothing);
    expect(find.widgetWithText(FilledButton, 'Switch account'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Sign out'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    authService.dispose();
    themeService.dispose();
  });

  testWidgets('confirming sign out navigates to /onboarding', (tester) async {
    SharedPreferences.setMockInitialValues({});
    const user = User(
      id: 'user-1',
      email: 'user@example.com',
      displayName: 'User One',
    );
    final authService = _ProfileAuthService(user);
    final themeService = ThemeService();
    final router = GoRouter(
      initialLocation: '/profile',
      routes: [
        GoRoute(
          path: '/profile',
          builder: (_, __) => ProfileScreen(
            authService: authService,
            userService: UserService(),
            channelService: ChannelService(),
            themeService: themeService,
          ),
        ),
        GoRoute(
          path: '/onboarding',
          builder: (_, __) => const Scaffold(
            body: Center(child: Text('Onboarding Destination')),
          ),
        ),
      ],
    );

    await tester.pumpWidget(
      MaterialApp.router(
        theme: themeService.lightTheme,
        routerConfig: router,
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.widgetWithText(FilledButton, 'Sign out'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign out and clear data'));
    await tester.pumpAndSettle();

    expect(authService.signOutCount, 1);
    expect(find.text('Onboarding Destination'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    router.dispose();
    authService.dispose();
    themeService.dispose();
  });
}
